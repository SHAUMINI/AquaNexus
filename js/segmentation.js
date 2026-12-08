
"use strict";

// AQUANEXUS WEB - SEGMENTATION ENGINE

async function runSegmentation(name, image) {

    const prediction = await AquaEngine.predict(
        name, image
    );

    const outputs = Object.values(prediction.output);

    const detection = outputs.find(
        item => item.dims.length === 3
    );

    const prototype = outputs.find(
        item => item.dims.length === 4
    );

    if (!detection || !prototype) {
        throw new Error(
            "Invalid segmentation output: " + name
        );
    }

    const values = detection.data;
    const proto = prototype.data;

    const count = detection.dims[2];

    const maskChannels = prototype.dims[1];
    const maskHeight = prototype.dims[2];
    const maskWidth = prototype.dims[3];

    const maskArea = maskHeight * maskWidth;

    const classCount = prediction.classes.length;

    const channels = 4 + classCount + maskChannels;

    if (detection.dims[1] !== channels) {
        throw new Error(
            "Unexpected segmentation dimensions."
        );
    }

    const t = prediction.transform;

    const size = AquaEngine.MODEL_CONFIG[name].size;

    const candidates = [];

    for (let i = 0; i < count; i++) {

        let score = 0;
        let classId = 0;

        for (let c = 0; c < classCount; c++) {

            const value =
                values[(4 + c) * count + i];

            if (value > score) {
                score = value;
                classId = c;
            }
        }

        if (score < 0.5) continue;

        const cx = values[i];
        const cy = values[count + i];
        const w = values[2 * count + i];
        const h = values[3 * count + i];

        const box = [
            cx - w / 2,
            cy - h / 2,
            cx + w / 2,
            cy + h / 2
        ];

        const coefficients = [];

        for (let k = 0; k < maskChannels; k++) {

            coefficients.push(
                values[
                    (4 + classCount + k) * count + i
                ]
            );
        }

        candidates.push({

            class: prediction.classes[classId],

            confidence: score * 100,

            bbox: box,

            coefficients
        });
    }

    const selected = browserNMS(candidates);

    const union = new Uint8Array(maskArea);

    for (const item of selected) {

        const [x1, y1, x2, y2] = item.bbox;

        for (let y = 0; y < maskHeight; y++) {

            for (let x = 0; x < maskWidth; x++) {

                const inputX =
                    (x + 0.5) * size / maskWidth;

                const inputY =
                    (y + 0.5) * size / maskHeight;

                if (
                    inputX < x1 ||
                    inputX > x2 ||
                    inputY < y1 ||
                    inputY > y2
                ) {
                    continue;
                }

                const index = y * maskWidth + x;

                if (union[index]) continue;

                let value = 0;

                for (let k = 0; k < maskChannels; k++) {

                    value +=
                        item.coefficients[k] *
                        proto[k * maskArea + index];
                }

                // Sigmoid probability greater than 0.5
                // is equivalent to a positive logit.

                if (value > 0) {
                    union[index] = 1;
                }
            }
        }
    }

    const originalMask = new Uint8Array(
        t.width * t.height
    );

    let pixels = 0;

    for (let y = 0; y < t.height; y++) {

        for (let x = 0; x < t.width; x++) {

            const mx = Math.floor(
                (x * t.ratio + t.padX) *
                maskWidth / size
            );

            const my = Math.floor(
                (y * t.ratio + t.padY) *
                maskHeight / size
            );

            if (
                mx >= 0 &&
                mx < maskWidth &&
                my >= 0 &&
                my < maskHeight &&
                union[my * maskWidth + mx]
            ) {

                originalMask[y * t.width + x] = 1;

                pixels++;
            }
        }
    }

    return {
        name,
        mask: originalMask,
        pixels,
        width: t.width,
        height: t.height,
        instances: selected.length
    };
}


// ==========================================
// MASK VISUALISATION
// ==========================================

function drawBrowserMask(ctx, result, color) {

    const overlay = document.createElement("canvas");

    overlay.width = result.width;
    overlay.height = result.height;

    const overlayCtx = overlay.getContext("2d");

    const pixels = overlayCtx.createImageData(
        result.width,
        result.height
    );

    for (let i = 0; i < result.mask.length; i++) {

        if (!result.mask[i]) continue;

        pixels.data[i * 4] = color[0];
        pixels.data[i * 4 + 1] = color[1];
        pixels.data[i * 4 + 2] = color[2];
        pixels.data[i * 4 + 3] = color[3];
    }

    overlayCtx.putImageData(pixels, 0, 0);

    ctx.drawImage(overlay, 0, 0);
}


function maskIntersection(a, b) {

    let count = 0;

    for (let i = 0; i < a.length; i++) {

        if (a[i] && b[i]) {
            count++;
        }
    }

    return count;
}


// ==========================================
// PHYSICAL INSPECTION
// ==========================================

async function runPhysicalInspection(image, ctx) {

    const skin = await runSegmentation(
        "skin", image
    );

    const top = await runSegmentation(
        "topskin", image
    );

    const scale = await runSegmentation(
        "scale", image
    );

    drawBrowserMask(ctx, skin, [0, 180, 255, 65]);

    drawBrowserMask(ctx, top, [180, 60, 255, 100]);

    drawBrowserMask(ctx, scale, [255, 40, 40, 160]);

    const scaleInsideSkin = maskIntersection(
        scale.mask,
        skin.mask
    );

    const topInsideSkin = maskIntersection(
        top.mask,
        skin.mask
    );

    const scalePercentage = skin.pixels > 0

        ? scaleInsideSkin / skin.pixels * 100

        : null;

    const topPercentage = skin.pixels > 0

        ? topInsideSkin / skin.pixels * 100

        : null;

    return {

        skin_pixels: skin.pixels,

        scale_loss_pixels: scale.pixels,

        topskin_pixels: top.pixels,

        scale_loss_percentage: scalePercentage,

        topskin_percentage: topPercentage,

        health_findings: [

            `Detected skin area: ${skin.pixels} pixels.`,

            `Possible scale-loss area: ${scale.pixels} pixels.`,

            `Upper skin area: ${top.pixels} pixels.`,

            skin.pixels > 0
                ? `Estimated scale loss within detected skin: ${scalePercentage.toFixed(2)}%.`
                : "No skin reference detected. Area percentage unavailable."
        ],

        limitations: [

            "Segmentation estimates visible image regions.",

            "Pixel area is not physical surface area.",

            "Results require independent validation."
        ]
    };
}


// ==========================================
// PHYSICAL AND COMBINED ANALYSIS
// ==========================================

const previousClassificationAnalysis = analyseMedia;

analyseMedia = async function () {

    const mode = selectedMode();

    if (!["inspection", "combined"].includes(mode)) {

        return previousClassificationAnalysis();
    }

    if (processing) return;

    if (!selectedFile) {

        notify("Upload an image first.");

        return;
    }

    if (getFileType(selectedFile) !== "image") {

        notify("Video integration is pending.");

        return;
    }

    processing = true;

    resetMediaResult();

    $("analyseMediaBtn").disabled = true;
    $("clearMediaBtn").disabled = true;
    $("mediaInput").disabled = true;

    $("analyseMediaBtn").textContent =
        "Analysing...";

    $("progressBar").classList.add("running");

    document.querySelectorAll(
        'input[name="analysisMode"]'
    ).forEach(input => {
        input.disabled = true;
    });

    try {

        const image = await loadBrowserImage(
            selectedFile
        );

        const canvas = document.createElement("canvas");

        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;

        const ctx = canvas.getContext("2d");

        ctx.drawImage(image, 0, 0);

        setStatus(
            "mediaStatus",
            "Running physical segmentation..."
        );

        const inspection = await runPhysicalInspection(
            image,
            ctx
        );

        const data = {

            status: "success",

            assessment_id: Date.now().toString(),

            analysis_mode: mode,

            media_type: "image",

            original: previewURL,

            ...inspection,

            recommendations: [

                "Review detected regions with an aquatic animal health professional."
            ],

            message: "Browser AI analysis completed."
        };

        if (mode === "combined") {

            setStatus(
                "mediaStatus",
                "Running species and growth screening..."
            );

            const speciesPrediction =
                await AquaEngine.predict(
                    "species", image
                );

            const groupPrediction =
                await AquaEngine.predict(
                    "group", image
                );

            const species = decodeBrowserDetections(
                speciesPrediction
            );

            const group = decodeBrowserDetections(
                groupPrediction
            );

            drawBrowserDetections(ctx, species);

            drawBrowserDetections(ctx, group);

            data.species_detections = species;

            data.detections = group;

            data.total_detections = group.length;

            data.healthy_count = group.filter(
                item => item.class === "healthy"
            ).length;

            data.growth_stunted_count = group.filter(
                item => item.class === "loser"
            ).length;

            data.salmonid_count = species.filter(
                item => item.class === "salmonid"
            ).length;

            data.saithe_count = species.filter(
                item => item.class === "saithe"
            ).length;

            setStatus(
                "mediaStatus",
                "Running disease and sea lice screening..."
            );

            const disease = await AquaEngine.classify(
                "disease", image
            );

            const lice = await AquaEngine.classify(
                "lice", image
            );

            data.disease_classification = {

                label: disease[0].class,

                confidence: disease[0].confidence,

                probabilities: disease
            };

            data.lice_classification = {

                label: lice[0].class,

                confidence: lice[0].confidence,

                probabilities: lice
            };

            data.disease_validated_for_salmon = false;

            data.health_findings.push(

                `Normal growth detections: ${data.healthy_count}`,

                `Possible growth-stunted detections: ${data.growth_stunted_count}`,

                `Experimental disease class: ${disease[0].class}`,

                `Sea lice image class: ${lice[0].class}`
            );

            data.limitations.push(

                "Species and growth detections may refer to the same fish.",

                "Disease model is not validated for Atlantic salmon.",

                "Sea lice classification does not measure parasite count.",

                "Combined model outputs are not a confirmed diagnosis."
            );
        }

        const blob = await new Promise(
            (resolve, reject) => {

                canvas.toBlob(value => {

                    if (value) {
                        resolve(value);
                    } else {
                        reject(
                            new Error("Image export failed.")
                        );
                    }

                }, "image/png");
            }
        );

        if (browserOutputURL) {

            URL.revokeObjectURL(browserOutputURL);
        }

        browserOutputURL = URL.createObjectURL(blob);

        data.processed = browserOutputURL;

        mediaResult = data;

        showMedia(
            $("processedPreview"),
            browserOutputURL,
            "image"
        );

        $("downloadMedia").href = browserOutputURL;

        $("downloadMedia").download =
            `AquaNexus_${mode}_Analysis.png`;

        $("downloadMedia").classList.remove("disabled");

        renderDetectionResults(data);

        updateHealth(data);

        $("progressBar").classList.remove("running");

        $("progressBar").style.width = "100%";

        setStatus("mediaStatus", data.message);

        notify("AquaVision analysis completed.");

    } catch (error) {

        console.error(error);

        $("progressBar").classList.remove("running");

        $("progressBar").style.width = "0%";

        setStatus(
            "mediaStatus",
            error.message,
            true
        );

        notify("Analysis failed.");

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
    }
};

console.log("AquaNexus segmentation module loaded.");
