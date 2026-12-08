// ==========================================
// AQUANEXUS V4 — AQUATIC INTELLIGENCE
// ==========================================

"use strict";

const $ = id => document.getElementById(id);

let selectedFile = null;
let previewURL = null;
let mediaResult = null;
let waterResult = null;
let fusionResult = null;
let processing = false;
let toastTimer = null;

const HISTORY_KEY = "aquanexus_v4_history";


// ==========================================
// ANALYSIS MODES
// ==========================================

const modes = {

    group: {
        name: "Growth screening",
        description:
            "Use underwater salmon images or videos. " +
            "Identifies normal growth and possible " +
            "growth-stunted visual patterns."
    },

    species: {
        name: "Species detection",
        description:
            "Detects salmonid and saithe using the " +
            "trained NorFisk object detection model."
    },

    inspection: {
        name: "Physical inspection",
        description:
            "Uses three segmentation models to examine " +
            "skin, upper skin and possible scale loss. " +
            "Clear close-up fish images are recommended."
    },

    disease: {
        name: "Disease screening",
        description:
            "Experimental classification using seven " +
            "freshwater fish disease dataset categories. " +
            "Not validated for Atlantic salmon."
    },

    lice: {
        name: "Sea lice screening",
        description:
            "Classifies image patterns as positive or negative. " +
            "Use images similar to the training dataset. " +
            "Does not count or locate individual parasites."
    },

    combined: {
        name: "Combined analysis",
        description:
            "Runs multiple AI models for experimental " +
            "visual screening. Results from different " +
            "models are not a confirmed diagnosis. " +
            "Processing may take longer on CPU."
    }

};


// ==========================================
// WATER SENSOR CONFIGURATION
// ==========================================

const sensors = [

    {
        id: "temperature",
        name: "Temperature",
        unit: "°C",
        min: 8,
        max: 16,
        value: 12,
        sliderMin: 0,
        sliderMax: 30,
        step: 0.1,
        stress: 22
    },

    {
        id: "ph",
        name: "pH",
        unit: "pH",
        min: 7.5,
        max: 8.5,
        value: 8,
        sliderMin: 4,
        sliderMax: 10,
        step: 0.1,
        stress: 6.2
    },

    {
        id: "oxygen",
        name: "Dissolved oxygen",
        unit: "mg/L",
        min: 7,
        max: 12,
        value: 9,
        sliderMin: 0,
        sliderMax: 15,
        step: 0.1,
        stress: 3.5
    },

    {
        id: "salinity",
        name: "Salinity",
        unit: "ppt",
        min: 28,
        max: 35,
        value: 32,
        sliderMin: 0,
        sliderMax: 45,
        step: 0.1,
        stress: 20
    },

    {
        id: "ammonia",
        name: "Unionised ammonia",
        unit: "mg/L",
        min: 0,
        max: 0.02,
        value: 0.01,
        sliderMin: 0,
        sliderMax: 0.2,
        step: 0.001,
        stress: 0.08
    },

    {
        id: "nitrite",
        name: "Nitrite",
        unit: "mg/L",
        min: 0,
        max: 0.1,
        value: 0.04,
        sliderMin: 0,
        sliderMax: 1,
        step: 0.01,
        stress: 0.45
    },

    {
        id: "turbidity",
        name: "Turbidity",
        unit: "NTU",
        min: 0,
        max: 10,
        value: 3,
        sliderMin: 0,
        sliderMax: 50,
        step: 0.1,
        stress: 28
    }

];


// ==========================================
// GENERAL UTILITIES
// ==========================================

function escapeHTML(value) {

    return String(value ?? "")

        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}


function formatNumber(value, decimals = 2) {

    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "—";
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
        return "—";
    }

    return Number(number.toFixed(decimals)).toString();

}


function formatConfidence(value) {

    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "—";
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
        return "—";
    }

    // Detection confidence is returned as a percentage.
    return `${number.toFixed(1)}%`;

}


function readableLabel(value) {

    const label = String(value ?? "Unknown");

    const labels = {

        healthy: "Normal growth pattern",

        loser: "Possible growth-stunted pattern",

        salmonid: "Salmonid",

        saithe: "Saithe",

        scale_loss: "Possible scale loss",

        skin: "Skin region",

        top_skin: "Upper skin region",

        positive: "Positive image pattern",

        negative: "Negative image pattern",

        "Healthy Fish": "Healthy reference class"

    };

    return labels[label] || label.replace(/_/g, " ");

}


function notify(message) {

    const toast = $("toast");

    toast.textContent = message;

    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {

        toast.classList.remove("show");

    }, 3500);

}


function setStatus(id, message, error = false) {

    const element = $(id);

    element.textContent = message;

    element.classList.toggle("error", error);

}


function selectedMode() {

    const element = document.querySelector(
        'input[name="analysisMode"]:checked'
    );

    return element ? element.value : "group";

}


function updateModeDescription() {

    const mode = selectedMode();

    $("modeDescription").textContent =
        modes[mode].description;

}


function renderList(container, items, fallback) {

    container.replaceChildren();

    if (!Array.isArray(items) || !items.length) {

        container.textContent = fallback;

        return;

    }

    items.forEach(item => {

        const row = document.createElement("div");

        row.className = "result-row";

        row.textContent =
            typeof item === "string"
                ? item
                : JSON.stringify(item);

        container.appendChild(row);

    });

}


// ==========================================
// ENGINE CONNECTION
// ==========================================

async function checkEngine() {

    try {

        const response = await fetch(
            "/api/status",
            { cache: "no-store" }
        );

        if (!response.ok) {

            throw new Error("Engine unavailable");

        }

        const data = await response.json();

        if (data.status !== "online") {

            throw new Error("Engine is not online");

        }

        $("engineStatus").textContent =
            `${data.engine || "AquaVision V4"} · Online`;

        $("engineDot").className = "live-dot online";

        $("modelCount").textContent =
            data.model_count ?? "—";

        $("deviceStatus").textContent =
            String(data.device ?? "CPU").toUpperCase();

        if (Array.isArray(data.analysis_modes)) {

            document.querySelectorAll(
                'input[name="analysisMode"]'
            ).forEach(input => {

                input.disabled =
                    !data.analysis_modes.includes(input.value);

            });

        }

    } catch (error) {

        $("engineStatus").textContent =
            "Engine disconnected";

        $("engineDot").className = "live-dot offline";

        $("modelCount").textContent = "—";

        $("deviceStatus").textContent = "—";

    }

}


// ==========================================
// THEME AND NAVIGATION
// ==========================================

function initialiseTheme() {

    let savedTheme = "dark";

    try {

        savedTheme =
            localStorage.getItem("aquanexus_theme") || "dark";

    } catch (error) {

        // Browser storage may be unavailable.

    }

    document.documentElement.dataset.theme = savedTheme;

    $("themeToggle").textContent =
        savedTheme === "dark" ? "☼" : "☾";

}


function toggleTheme() {

    const current =
        document.documentElement.dataset.theme;

    const next = current === "dark" ? "light" : "dark";

    document.documentElement.dataset.theme = next;

    $("themeToggle").textContent =
        next === "dark" ? "☼" : "☾";

    try {

        localStorage.setItem("aquanexus_theme", next);

    } catch (error) {

        // Theme still works without storage.

    }

}


async function toggleFullscreen() {

    try {

        if (!document.fullscreenElement) {

            await document.documentElement.requestFullscreen();

        } else {

            await document.exitFullscreen();

        }

    } catch (error) {

        notify("Fullscreen is unavailable.");

    }

}


// ==========================================
// MEDIA PREVIEW
// ==========================================

function showPlaceholder(container, message) {

    container.replaceChildren();

    const placeholder = document.createElement("span");

    placeholder.className = "placeholder";

    placeholder.textContent = message;

    container.appendChild(placeholder);

}


function showMedia(container, url, type) {

    container.replaceChildren();

    const isVideo = type === "video";

    const element = document.createElement(
        isVideo ? "video" : "img"
    );

    element.src = url;

    if (isVideo) {

        element.controls = true;

        element.playsInline = true;

        element.preload = "metadata";

    } else {

        element.alt = "Aquatic screening image";

    }

    element.addEventListener("error", () => {

        showPlaceholder(
            container,
            "Media could not be displayed."
        );

    });

    container.appendChild(element);

}


function getFileType(file) {

    if (file.type.startsWith("video/")) {

        return "video";

    }

    if (file.type.startsWith("image/")) {

        return "image";

    }

    const extension =
        file.name.split(".").pop().toLowerCase();

    if (
        ["mp4", "avi", "mov", "mkv", "webm", "m4v"]
            .includes(extension)
    ) {

        return "video";

    }

    if (
        ["jpg", "jpeg", "png", "bmp", "webp", "tif", "tiff"]
            .includes(extension)
    ) {

        return "image";

    }

    return null;

}


function invalidateFusion() {

    fusionResult = null;

    $("fusionStatus").textContent = "Pending";

    $("fusionDetails").textContent =
        "Generate a new integrated assessment.";

}


function resetMediaResult() {

    mediaResult = null;

    showPlaceholder(
        $("processedPreview"),
        "Awaiting AI analysis"
    );

    $("detectionResults").replaceChildren();

    $("downloadMedia").removeAttribute("href");

    $("downloadMedia").classList.add("disabled");

    $("progressBar").classList.remove("running");

    $("progressBar").style.width = "0%";

    $("fishHealth").textContent = "Not assessed";

    $("fishHealthDetails").textContent =
        "Run AquaVision to generate observations.";

    $("healthRecommendations").textContent =
        "No assessment available.";

    $("fusionVision").textContent = "Not assessed";

    invalidateFusion();

}


function handleFile(file) {

    if (!file || processing) {

        return;

    }

    const type = getFileType(file);

    if (!type) {

        notify("Please select a supported image or video.");

        return;

    }

    if (file.size > 100 * 1024 * 1024) {

        notify("The file exceeds the 100 MB upload limit.");

        return;

    }

    if (previewURL) {

        URL.revokeObjectURL(previewURL);

    }

    selectedFile = file;

    previewURL = URL.createObjectURL(file);

    resetMediaResult();

    $("fileName").textContent =
        `${file.name} · ${(file.size / 1048576).toFixed(2)} MB`;

    showMedia(
        $("originalPreview"),
        previewURL,
        type
    );

    setStatus(
        "mediaStatus",
        "File ready. Select an analysis mode and run AI analysis."
    );

    notify("Media loaded successfully.");

}


function clearMedia() {

    if (processing) {

        return;

    }

    if (previewURL) {

        URL.revokeObjectURL(previewURL);

    }

    previewURL = null;

    selectedFile = null;

    $("mediaInput").value = "";

    $("fileName").textContent = "No file selected";

    showPlaceholder(
        $("originalPreview"),
        "Original media will appear here"
    );

    resetMediaResult();

    setStatus("mediaStatus", "Ready for analysis.");

}


function expandMedia(id) {

    const media = $(id).querySelector("img, video");

    if (!media) {

        notify("No media available.");

        return;

    }

    const type =
        media.tagName === "VIDEO" ? "video" : "image";

    showMedia(
        $("dialogMedia"),
        media.currentSrc || media.src,
        type
    );

    $("mediaDialog").showModal();

}


// ==========================================
// AI ANALYSIS
// ==========================================

async function analyseMedia() {

    if (processing) {

        return;

    }

    if (!selectedFile) {

        notify("Please upload an image or video first.");

        return;

    }

    const mode = selectedMode();

    const formData = new FormData();

    formData.append("file", selectedFile);

    formData.append("mode", mode);

    processing = true;

    resetMediaResult();

    $("analyseMediaBtn").disabled = true;

    $("clearMediaBtn").disabled = true;

    $("mediaInput").disabled = true;

    document.querySelectorAll(
        'input[name="analysisMode"]'
    ).forEach(input => {

        input.disabled = true;

    });

    $("analyseMediaBtn").textContent = "Analysing...";

    $("progressBar").classList.add("running");

    setStatus(
        "mediaStatus",
        `Running ${modes[mode].name}. ` +
        "Please wait for the AI engine to finish."
    );

    try {

        const response = await fetch("/api/analyse", {

            method: "POST",

            body: formData

        });

        const data = await response.json();

        if (!response.ok || data.error) {

            throw new Error(
                data.error || "AI analysis failed."
            );

        }

        mediaResult = data;

        mediaResult.analysis_mode =
            data.analysis_mode || mode;

        const processedURL =
            data.processed ||
            data.processed_url ||
            data.result_url;

        const mediaType =
            data.media_type || getFileType(selectedFile);

        if (processedURL) {

            showMedia(
                $("processedPreview"),
                processedURL,
                mediaType
            );

            $("downloadMedia").href = processedURL;

            $("downloadMedia").classList.remove("disabled");

        } else {

            showPlaceholder(
                $("processedPreview"),
                "No processed media returned by the server."
            );

        }

        renderDetectionResults(data);

        updateHealth(data);

        $("progressBar").classList.remove("running");

        $("progressBar").style.width = "100%";

        setStatus(
            "mediaStatus",
            data.message ||
            "AI screening completed. Results are not confirmed diagnoses."
        );

        notify("AquaVision analysis completed.");

    } catch (error) {

        $("progressBar").classList.remove("running");

        $("progressBar").style.width = "0%";

        setStatus(
            "mediaStatus",
            error.message || "Unable to complete analysis.",
            true
        );

        notify("Analysis failed. Check the Flask terminal.");

    } finally {

        processing = false;

        $("analyseMediaBtn").disabled = false;

        $("clearMediaBtn").disabled = false;

        $("mediaInput").disabled = false;

        $("analyseMediaBtn").textContent =
            "Run AI analysis ↗";

        document.querySelectorAll(
            'input[name="analysisMode"]'
        ).forEach(input => {

            input.disabled = false;

        });

        checkEngine();

    }

}


// ==========================================
// DISPLAY AI RESULTS
// ==========================================

function addResultCard(label, value) {

    if (value === undefined || value === null) {

        return;

    }

    const card = document.createElement("article");

    card.className = "result-card";

    const title = document.createElement("small");

    title.textContent = label;

    const result = document.createElement("strong");

    result.textContent = String(value);

    card.append(title, result);

    $("detectionResults").appendChild(card);

}


function addPercentageCard(label, value) {

    if (value === undefined || value === null) {

        return;

    }

    addResultCard(
        label,
        `${formatNumber(value)}%`
    );

}


function renderClassification(title, result) {

    if (!result) {

        return;

    }

    if (typeof result === "string") {

        addResultCard(title, readableLabel(result));

        return;

    }

    if (Array.isArray(result)) {

        result.forEach((item, index) => {

            renderClassification(
                `${title} ${index + 1}`,
                item
            );

        });

        return;

    }

    if (typeof result !== "object") {

        return;

    }

    const label =
        result.label ??
        result.class ??
        result.class_name ??
        result.prediction ??
        result.top1_class ??
        result.top_class ??
        result.top1_label ??
        result.name ??
        result.status;

    const confidence =
        result.confidence ??
        result.score ??
        result.probability ??
        result.top1_confidence;

    if (label !== undefined) {

        addResultCard(
            title,
            readableLabel(label)
        );

    }

    if (confidence !== undefined) {

        // Display the raw server score because the
        // classification score scale may vary.

        addResultCard(
            `${title} — model score`,
            formatNumber(confidence, 4)
        );

    }

    const probabilities =
        result.probabilities ??
        result.predictions ??
        result.top_predictions ??
        result.top5;

    if (Array.isArray(probabilities)) {

        probabilities.forEach(item => {

            if (typeof item !== "object" || !item) {

                return;

            }

            const name =
                item.class ??
                item.label ??
                item.class_name ??
                item.name;

            const score =
                item.confidence ??
                item.score ??
                item.probability;

            if (name !== undefined) {

                addResultCard(
                    readableLabel(name),
                    formatNumber(score, 4)
                );

            }

        });

    } else if (
        probabilities &&
        typeof probabilities === "object"
    ) {

        Object.entries(probabilities).forEach(
            ([name, score]) => {

                if (typeof score === "number") {

                    addResultCard(
                        readableLabel(name),
                        formatNumber(score, 4)
                    );

                }

            }
        );

    }

    // Preserve unrecognised classifier output rather
    // than inventing a prediction or hiding the data.

    if (
        label === undefined &&
        confidence === undefined &&
        !probabilities
    ) {

        addResultCard(
            title,
            JSON.stringify(result)
        );

    }

}


function renderDetectionResults(data) {

    $("detectionResults").replaceChildren();

    const mode = data.analysis_mode || selectedMode();

    const isVideo = data.media_type === "video";

    addResultCard(
        "Analysis mode",
        modes[mode]?.name || mode
    );

    if (isVideo) {

        addResultCard(
            "Frames processed",
            data.frames_processed
        );

        if (
            ["group", "species", "combined"].includes(mode)
        ) {

            addResultCard(
                "Total frame detections",
                data.total_frame_detections
            );

        }

        if (["group", "combined"].includes(mode)) {

            addResultCard(
                "Normal growth frame detections",
                data.healthy_frame_detections
            );

            addResultCard(
                "Growth-stunted frame detections",
                data.growth_stunted_frame_detections
            );

        }

        if (["species", "combined"].includes(mode)) {

            addResultCard(
                "Salmonid frame detections",
                data.salmonid_frame_detections
            );

            addResultCard(
                "Saithe frame detections",
                data.saithe_frame_detections
            );

        }

        addResultCard(
            "Counting method",
            "Frame detections, not unique fish"
        );

    } else {

        if (
            ["group", "species", "combined"].includes(mode)
        ) {

            addResultCard(
                "Total detections",
                data.total_detections
            );

        }

        if (["group", "combined"].includes(mode)) {

            addResultCard(
                "Normal growth detections",
                data.healthy_count
            );

            addResultCard(
                "Possible growth-stunted detections",
                data.growth_stunted_count
            );

        }

        if (["species", "combined"].includes(mode)) {

            addResultCard(
                "Salmonid detections",
                data.salmonid_count
            );

            addResultCard(
                "Saithe detections",
                data.saithe_count
            );

        }

    }

    // --------------------------------------
    // SEGMENTATION RESULTS
    // --------------------------------------

    if (["inspection", "combined"].includes(mode)) {

        addPercentageCard(
            "Estimated scale-loss area",
            data.scale_loss_percentage
        );

        addPercentageCard(
            "Upper skin area",
            data.topskin_percentage
        );

        addResultCard(
            "Skin pixels",
            data.skin_pixels
        );

        addResultCard(
            "Scale-loss pixels",
            data.scale_loss_pixels
        );

        addResultCard(
            "Upper skin pixels",
            data.topskin_pixels
        );

    }

    // --------------------------------------
    // DISEASE CLASSIFICATION
    // --------------------------------------

    if (["disease", "combined"].includes(mode)) {

        const diseaseResult =
            data.disease_classification ??
            data.disease_prediction ??
            data.disease_result ??
            data.disease_results ??
            data.disease_screening ??
            data.disease;

        if (diseaseResult) {

            renderClassification(
                "Experimental disease classification",
                diseaseResult
            );

        } else if (data.disease_class !== undefined) {

            renderClassification(
                "Experimental disease classification",
                {
                    class: data.disease_class,
                    confidence: data.disease_confidence
                }
            );

        } else {

            addResultCard(
                "Disease screening",
                data.disease_status || "No classification returned"
            );

        }

        addResultCard(
            "Salmon validation",
            "Not validated"
        );

    }

    // --------------------------------------
    // SEA LICE CLASSIFICATION
    // --------------------------------------

    if (["lice", "combined"].includes(mode)) {

        const liceResult =
            data.lice_classification ??
            data.lice_prediction ??
            data.lice_result ??
            data.lice_results ??
            data.lice_screening ??
            data.lice;

        if (liceResult) {

            renderClassification(
                "Sea lice image classification",
                liceResult
            );

        } else if (data.lice_class !== undefined) {

            renderClassification(
                "Sea lice image classification",
                {
                    class: data.lice_class,
                    confidence: data.lice_confidence
                }
            );

        } else {

            addResultCard(
                "Sea lice screening",
                data.lice_status || "No classification returned"
            );

        }

        addResultCard(
            "Parasite count",
            "Not measured"
        );

    }

    // --------------------------------------
    // INDIVIDUAL OBJECT DETECTIONS
    // --------------------------------------

    if (Array.isArray(data.detections)) {

        data.detections.forEach((item, index) => {

            addResultCard(
                `${index + 1}. ${readableLabel(item.class)}`,
                formatConfidence(item.confidence)
            );

        });

    }

    if (Array.isArray(data.species_detections)) {

        data.species_detections.forEach((item, index) => {

            addResultCard(
                `Species ${index + 1}: ` +
                readableLabel(item.class),

                formatConfidence(item.confidence)
            );

        });

    }

    if (
        Array.isArray(data.detections) &&
        data.detections.length === 0 &&
        ["group", "species"].includes(mode)
    ) {

        addResultCard(
            "Screening outcome",
            "No supported detection"
        );

    }

    // Show complete classifier output for inspection.

    if (["disease", "lice", "combined"].includes(mode)) {

        const details = document.createElement("details");

        details.className = "result-card";

        details.style.gridColumn = "1 / -1";

        const summary = document.createElement("summary");

        summary.textContent = "View complete AI response";

        summary.style.cursor = "pointer";

        const pre = document.createElement("pre");

        pre.style.whiteSpace = "pre-wrap";

        pre.style.overflowWrap = "anywhere";

        pre.style.fontSize = "12px";

        pre.style.marginTop = "15px";

        pre.textContent = JSON.stringify(data, null, 2);

        details.append(summary, pre);

        $("detectionResults").appendChild(details);

    }

}


// ==========================================
// AQUAHEALTH
// ==========================================

function updateHealth(data) {

    const mode = data.analysis_mode || selectedMode();

    let status = "Visual screening completed";

    const findings = Array.isArray(data.health_findings)
        ? [...data.health_findings]
        : [];

    const recommendations = Array.isArray(data.recommendations)
        ? [...data.recommendations]
        : [];

    if (mode === "species") {

        status = "Species screening only";

        findings.push(
            "Species detection does not assess fish health."
        );

    }

    if (
        Number(data.growth_stunted_count || 0) > 0 ||
        Number(data.growth_stunted_frame_detections || 0) > 0
    ) {

        status = "Possible growth concern";

        recommendations.push(
            "Review fish growth records, feeding distribution " +
            "and environmental measurements."
        );

    }

    if (
        ["inspection", "combined"].includes(mode) &&
        Number(data.scale_loss_pixels || 0) > 0
    ) {

        status = "Possible physical abnormality";

        recommendations.push(
            "Review the annotated region and arrange " +
            "professional fish-health assessment."
        );

    }

    if (["disease", "combined"].includes(mode)) {

        findings.push(
            "Disease classification is experimental and " +
            "has not been validated for Atlantic salmon."
        );

    }

    if (["lice", "combined"].includes(mode)) {

        findings.push(
            "Sea lice classification does not confirm " +
            "infestation severity or parasite count."
        );

    }

    if (
        ["group", "species"].includes(mode) &&
        data.total_detections === 0
    ) {

        status = "Inconclusive screening";

        findings.push(
            "No supported detection was returned. " +
            "This does not establish that the fish is healthy."
        );

    }

    findings.push(
        "Overall health and disease status require " +
        "independent biological assessment."
    );

    if (Array.isArray(data.limitations)) {

        findings.push(...data.limitations);

    } else if (typeof data.limitations === "string") {

        findings.push(data.limitations);

    }

    recommendations.push(
        "Verify concerning AI findings with a qualified " +
        "aquatic animal health professional."
    );

    $("fishHealth").textContent = status;

    $("fusionVision").textContent = status;

    renderList(
        $("fishHealthDetails"),
        [...new Set(findings)],
        "No specific finding returned."
    );

    renderList(
        $("healthRecommendations"),
        [...new Set(recommendations)],
        "No recommendation available."
    );

    invalidateFusion();

}


// ==========================================
// AQUASENSE — SENSOR CARDS
// ==========================================

function renderSensors() {

    $("sensorGrid").innerHTML = sensors.map(sensor => `

        <article class="sensor-card">

            <div class="sensor-header">

                <h3>${escapeHTML(sensor.name)}</h3>

                <span class="tag">SIM</span>

            </div>

            <div class="sensor-value">

                <span id="${sensor.id}Value">
                    ${sensor.value}
                </span>

                <small>${escapeHTML(sensor.unit)}</small>

            </div>

            <input
                id="${sensor.id}Slider"
                type="range"
                min="${sensor.sliderMin}"
                max="${sensor.sliderMax}"
                step="${sensor.step}"
                value="${sensor.value}"
                aria-label="${escapeHTML(sensor.name)}"
            >

            <div class="range-inputs">

                <label>

                    Minimum

                    <input
                        id="${sensor.id}Min"
                        type="number"
                        step="any"
                        value="${sensor.min}"
                    >

                </label>

                <label>

                    Maximum

                    <input
                        id="${sensor.id}Max"
                        type="number"
                        step="any"
                        value="${sensor.max}"
                    >

                </label>

            </div>

            <div id="${sensor.id}State" class="sensor-state">
                Not assessed
            </div>

        </article>

    `).join("");

    sensors.forEach(sensor => {

        $(`${sensor.id}Slider`).addEventListener(
            "input",
            () => {

                updateSensor(sensor);

                invalidateWater();

            }
        );

        $(`${sensor.id}Min`).addEventListener(
            "input",
            () => {

                updateSensor(sensor);

                invalidateWater();

            }
        );

        $(`${sensor.id}Max`).addEventListener(
            "input",
            () => {

                updateSensor(sensor);

                invalidateWater();

            }
        );

        updateSensor(sensor);

    });

}


function readSensor(sensor) {

    const value = Number(
        $(`${sensor.id}Slider`).value
    );

    const minimumInput =
        $(`${sensor.id}Min`).value;

    const maximumInput =
        $(`${sensor.id}Max`).value;

    const min = Number(minimumInput);

    const max = Number(maximumInput);

    let status = "Normal";

    if (
        minimumInput.trim() === "" ||
        maximumInput.trim() === "" ||
        !Number.isFinite(min) ||
        !Number.isFinite(max) ||
        min > max
    ) {

        status = "Invalid range";

    } else if (value < min) {

        status = "Low";

    } else if (value > max) {

        status = "High";

    }

    return {

        id: sensor.id,

        name: sensor.name,

        unit: sensor.unit,

        value,

        min,

        max,

        status

    };

}


function updateSensor(sensor) {

    const result = readSensor(sensor);

    $(`${sensor.id}Value`).textContent =
        formatNumber(result.value, 3);

    const state = $(`${sensor.id}State`);

    state.textContent =
        result.status === "Normal"
            ? "Within selected reference range"
            : result.status === "Invalid range"
                ? "Invalid reference range"
                : `${result.status} — outside reference range`;

    state.className =
        result.status === "Normal"
            ? "sensor-state normal"
            : "sensor-state abnormal";

}


function invalidateWater() {

    waterResult = null;

    $("waterScore").textContent = "—";

    $("waterGauge").style.setProperty(
        "--score",
        "0%"
    );

    $("waterStatus").textContent =
        "Reassessment required";

    $("waterChart").replaceChildren();

    $("recommendations").textContent =
        "Measurements changed. Run water analysis again.";

    $("fusionWater").textContent = "Not assessed";

    invalidateFusion();

}


// ==========================================
// WATER QUALITY ANALYSIS
// ==========================================

function analyseWater() {

    const parameters = sensors.map(readSensor);

    if (
        parameters.some(
            item => item.status === "Invalid range"
        )
    ) {

        notify("Correct the invalid minimum and maximum values.");

        return;

    }

    const normalCount = parameters.filter(
        item => item.status === "Normal"
    ).length;

    const score = Math.round(
        normalCount / parameters.length * 100
    );

    const status =
        score === 100
            ? "All selected ranges satisfied"
            : "Environmental review required";

    waterResult = {

        score,

        status,

        source: "Manual simulation",

        parameters

    };

    $("waterScore").textContent = `${score}%`;

    $("waterGauge").style.setProperty(
        "--score",
        `${score}%`
    );

    $("waterStatus").textContent = status;

    $("fusionWater").textContent =
        `${score}% compliance`;

    renderWaterChart(parameters);

    const recommendations = parameters

        .filter(item => item.status !== "Normal")

        .map(item =>

            `${item.name}: ${item.status}. ` +
            `Simulated reading ${item.value} ${item.unit}. ` +
            `Selected range ${item.min}–${item.max}. ` +
            "Verify actual measurements and review controls."

        );

    if (!recommendations.length) {

        recommendations.push(
            "All simulated readings are within " +
            "the selected reference ranges."
        );

    }

    recommendations.push(
        "Range compliance is not a validated fish-health " +
        "or water-safety score."
    );

    renderList(
        $("recommendations"),
        recommendations,
        "No environmental assessment available."
    );

    invalidateFusion();

    notify("Water-quality assessment completed.");

}


function renderWaterChart(parameters) {

    $("waterChart").innerHTML = parameters.map(item => {

        const sensor = sensors.find(
            sensor => sensor.id === item.id
        );

        const percentage = Math.max(
            0,
            Math.min(
                100,
                (item.value - sensor.sliderMin) /
                (sensor.sliderMax - sensor.sliderMin) *
                100
            )
        );

        return `

            <div class="chart-row">

                <span>${escapeHTML(item.name)}</span>

                <div class="chart-track">

                    <div
                        class="chart-fill ${item.status === "Normal"
                ? ""
                : "abnormal"
            }"
                        style="width:${percentage}%"
                    ></div>

                </div>

                <strong>
                    ${escapeHTML(formatNumber(item.value, 3))}
                </strong>

            </div>

        `;

    }).join("");

}


function applyWaterScenario(type) {

    sensors.forEach(sensor => {

        $(`${sensor.id}Slider`).value =
            type === "stress"
                ? sensor.stress
                : sensor.value;

        $(`${sensor.id}Min`).value = sensor.min;

        $(`${sensor.id}Max`).value = sensor.max;

        updateSensor(sensor);

    });

    invalidateWater();

    analyseWater();

}


function resetWater() {

    sensors.forEach(sensor => {

        $(`${sensor.id}Slider`).value = sensor.value;

        $(`${sensor.id}Min`).value = sensor.min;

        $(`${sensor.id}Max`).value = sensor.max;

        updateSensor(sensor);

    });

    invalidateWater();

    $("waterStatus").textContent = "Not assessed";

    notify("Water simulation reset.");

}


// ==========================================
// AQUAFUSION
// ==========================================

function analyseFusion() {

    if (!mediaResult || !waterResult) {

        notify(
            "Complete both AI and water-quality assessments first."
        );

        return;

    }

    const findings = [];

    const growthConcern =

        Number(mediaResult.growth_stunted_count || 0) > 0 ||

        Number(
            mediaResult.growth_stunted_frame_detections || 0
        ) > 0;

    const physicalConcern =

        Number(mediaResult.scale_loss_pixels || 0) > 0 ||

        Number(mediaResult.scale_loss_percentage || 0) > 0;

    const waterConcern = waterResult.score < 100;

    const visualConcern =
        growthConcern || physicalConcern;

    let status = "Further verification required";

    if (visualConcern && waterConcern) {

        status = "Combined review required";

        findings.push(
            "Potential visual concerns and simulated " +
            "environmental deviations are both present."
        );

    } else if (visualConcern) {

        status = "Visual review required";

        findings.push(
            "Potential visual abnormalities require " +
            "further assessment."
        );

    } else if (waterConcern) {

        status = "Environmental review required";

        findings.push(
            "One or more simulated measurements fall " +
            "outside the selected reference ranges."
        );

    } else {

        findings.push(
            "The available results do not establish " +
            "that fish are healthy or disease-free."
        );

    }

    if (growthConcern) {

        findings.push(
            "Possible growth-stunted visual patterns identified."
        );

    }

    if (physicalConcern) {

        findings.push(
            "Possible scale-loss regions identified."
        );

    }

    findings.push(
        `Simulated environmental compliance: ${waterResult.score}%.`
    );

    if (
        ["disease", "combined"].includes(
            mediaResult.analysis_mode
        )
    ) {

        findings.push(
            "Experimental freshwater disease classification " +
            "requires salmon-specific validation."
        );

    }

    if (
        ["lice", "combined"].includes(
            mediaResult.analysis_mode
        )
    ) {

        findings.push(
            "Sea lice image classification is not a " +
            "validated infestation count."
        );

    }

    findings.push(
        "The association between environmental readings " +
        "and visual abnormalities does not establish causation."
    );

    fusionResult = {

        status,

        visualConcern,

        waterConcern,

        waterScore: waterResult.score,

        findings

    };

    $("fusionStatus").textContent = status;

    renderList(
        $("fusionDetails"),
        findings,
        "No integrated assessment available."
    );

    notify("AquaFusion assessment completed.");

}


// ==========================================
// PDF REPORT
// ==========================================

async function generateReport(event) {

    if (event) {

        event.preventDefault();

    }

    const farm = $("farmName").value.trim();

    const tank = $("tankId").value.trim();

    const operator = $("operatorName").value.trim();

    const notes = $("reportNotes").value.trim();

    if (!farm || !tank || !operator) {

        notify("Enter farm, tank and operator information.");

        return;

    }

    if (processing) {

        notify("Wait for the current AI analysis to finish.");

        return;

    }

    if (!mediaResult && !waterResult) {

        notify("Complete at least one assessment first.");

        return;

    }

    const payload = {

        farm,

        tank,

        operator,

        notes,

        media: mediaResult
            ? {
                assessment_id: mediaResult.assessment_id
            }
            : null,

        water: waterResult,

        fusion: fusionResult

    };

    $("reportBtn").disabled = true;

    $("reportBtn").textContent = "Generating PDF...";

    setStatus(
        "reportStatus",
        "Preparing your AquaNexus assessment report."
    );

    try {

        const response = await fetch("/api/report", {

            method: "POST",

            headers: {

                "Content-Type": "application/json"

            },

            body: JSON.stringify(payload)

        });

        if (!response.ok) {

            let message = "PDF generation failed.";

            try {

                const error = await response.json();

                message = error.error || message;

            } catch (error) {

                // Use the default error message.

            }

            throw new Error(message);

        }

        const contentType =
            response.headers.get("content-type") || "";

        if (!contentType.includes("application/pdf")) {

            throw new Error(
                "The server did not return a PDF document."
            );

        }

        const blob = await response.blob();

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;

        const date = new Date()

            .toISOString()

            .slice(0, 10);

        link.download =
            `AquaNexus_Report_${date}.pdf`;

        document.body.appendChild(link);

        link.click();

        link.remove();

        setTimeout(() => {

            URL.revokeObjectURL(url);

        }, 30000);

        saveHistory({

            date: new Date().toISOString(),

            farm,

            tank,

            mode: mediaResult?.analysis_mode || null,

            waterScore: waterResult?.score ?? null,

            fusionStatus:
                fusionResult?.status || "Not assessed"

        });

        setStatus(
            "reportStatus",
            "PDF report generated successfully."
        );

        notify("AquaPassport report downloaded.");

    } catch (error) {

        setStatus(
            "reportStatus",
            error.message,
            true
        );

        notify("Unable to generate report.");

    } finally {

        $("reportBtn").disabled = false;

        $("reportBtn").textContent =
            "Generate PDF report ↓";

    }

}


// ==========================================
// LOCAL HISTORY
// ==========================================

function getHistory() {

    try {

        const stored = JSON.parse(
            localStorage.getItem(HISTORY_KEY) || "[]"
        );

        return Array.isArray(stored) ? stored : [];

    } catch (error) {

        return [];

    }

}


function saveHistory(item) {

    const history = getHistory();

    history.unshift(item);

    try {

        localStorage.setItem(
            HISTORY_KEY,
            JSON.stringify(history.slice(0, 30))
        );

    } catch (error) {

        notify("Report generated, but local history could not be saved.");

    }

    renderHistory();

}


function renderHistory() {

    const history = getHistory();

    const container = $("historyList");

    container.replaceChildren();

    if (!history.length) {

        container.textContent = "No saved assessments.";

        return;

    }

    history.forEach(item => {

        const row = document.createElement("div");

        row.className = "result-row";

        const information = document.createElement("div");

        const title = document.createElement("strong");

        title.textContent =
            `${item.farm} — ${item.tank}`;

        const date = document.createElement("p");

        date.textContent =
            new Date(item.date).toLocaleString();

        const mode = document.createElement("p");

        mode.textContent =
            modes[item.mode]?.name || "Water assessment";

        information.append(title, date, mode);

        const summary = document.createElement("div");

        const score = document.createElement("strong");

        score.textContent =
            item.waterScore === null
                ? "Not assessed"
                : `${item.waterScore}%`;

        const status = document.createElement("p");

        status.textContent =
            item.fusionStatus || "Not assessed";

        summary.append(score, status);

        row.append(information, summary);

        container.appendChild(row);

    });

}


function clearHistory() {

    if (!window.confirm("Clear local assessment history?")) {

        return;

    }

    try {

        localStorage.removeItem(HISTORY_KEY);

        renderHistory();

        notify("Local assessment history cleared.");

    } catch (error) {

        notify("Unable to clear local history.");

    }

}


// ==========================================
// EVENT LISTENERS
// ==========================================

function initialiseEvents() {

    $("themeToggle").addEventListener(
        "click",
        toggleTheme
    );

    $("fullscreenBtn").addEventListener(
        "click",
        toggleFullscreen
    );

    $("menuToggle").addEventListener(
        "click",
        () => {

            $("nav").classList.toggle("open");

        }
    );

    document.querySelectorAll("#nav a").forEach(link => {

        link.addEventListener("click", () => {

            $("nav").classList.remove("open");

        });

    });

    document.querySelectorAll(
        'input[name="analysisMode"]'
    ).forEach(input => {

        input.addEventListener("change", () => {

            updateModeDescription();

            resetMediaResult();

            setStatus(
                "mediaStatus",
                "Analysis mode changed. Run a new assessment."
            );

        });

    });

    const uploadZone = $("uploadZone");

    uploadZone.addEventListener("click", event => {

        if (
            !processing &&
            event.target !== $("mediaInput")
        ) {

            $("mediaInput").click();

        }

    });

    uploadZone.addEventListener("keydown", event => {

        if (
            event.key === "Enter" ||
            event.key === " "
        ) {

            event.preventDefault();

            if (!processing) {

                $("mediaInput").click();

            }

        }

    });

    $("mediaInput").addEventListener(
        "change",
        event => {

            handleFile(event.target.files[0]);

        }
    );

    uploadZone.addEventListener("dragover", event => {

        event.preventDefault();

        if (!processing) {

            uploadZone.classList.add("dragover");

        }

    });

    uploadZone.addEventListener("dragleave", () => {

        uploadZone.classList.remove("dragover");

    });

    uploadZone.addEventListener("drop", event => {

        event.preventDefault();

        uploadZone.classList.remove("dragover");

        if (!processing) {

            handleFile(event.dataTransfer.files[0]);

        }

    });

    $("analyseMediaBtn").addEventListener(
        "click",
        analyseMedia
    );

    $("clearMediaBtn").addEventListener(
        "click",
        clearMedia
    );

    document.querySelectorAll(
        "[data-expand]"
    ).forEach(button => {

        button.addEventListener("click", () => {

            expandMedia(button.dataset.expand);

        });

    });

    $("closeDialog").addEventListener("click", () => {

        $("mediaDialog").close();

    });

    $("mediaDialog").addEventListener("close", () => {

        $("dialogMedia").replaceChildren();

    });

    $("analyseWaterBtn").addEventListener(
        "click",
        analyseWater
    );

    $("normalWaterBtn").addEventListener(
        "click",
        () => applyWaterScenario("normal")
    );

    $("stressWaterBtn").addEventListener(
        "click",
        () => applyWaterScenario("stress")
    );

    $("resetWaterBtn").addEventListener(
        "click",
        resetWater
    );

    $("fusionBtn").addEventListener(
        "click",
        analyseFusion
    );

    $("reportForm").addEventListener(
        "submit",
        generateReport
    );

    $("clearHistoryBtn").addEventListener(
        "click",
        clearHistory
    );

}


// ==========================================
// APPLICATION INITIALISATION
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

    initialiseTheme();

    initialiseEvents();

    renderSensors();

    renderHistory();

    updateModeDescription();

    checkEngine();

    console.log("AquaNexus V4 frontend initialised.");

});