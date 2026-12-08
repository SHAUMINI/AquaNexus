
"use strict";

// AQUANEXUS BROWSER INTEGRATION V1

let browserEnginePromise = null;
let browserOutputURL = null;

async function checkEngine() {

    try {

        $("engineStatus").textContent =
            "Loading AquaVision Web...";

        if (!browserEnginePromise) {

            browserEnginePromise =
                AquaEngine.initialize(progress => {

                    $("engineStatus").textContent =
                        `Loading models ${progress.completed}/7`;

                    $("modelCount").textContent =
                        AquaEngine.status().model_count;

                });
        }

        await browserEnginePromise;

        const status = AquaEngine.status();

        $("engineStatus").textContent =
            status.model_count === 7
                ? "AquaVision Web · Online"
                : "AquaVision Web · Partial";

        $("engineDot").className =
            status.model_count === 7
                ? "live-dot online"
                : "live-dot offline";

        $("modelCount").textContent =
            status.model_count;

        $("deviceStatus").textContent =
            "BROWSER WASM";

    } catch (error) {

        $("engineStatus").textContent =
            "Browser engine error";

        $("engineDot").className =
            "live-dot offline";

        console.error(error);
    }
}


// ==========================================
// BOUNDING BOX UTILITIES
// ==========================================

function browserIoU(a, b) {

    const x1 = Math.max(a[0], b[0]);
    const y1 = Math.max(a[1], b[1]);

    const x2 = Math.min(a[2], b[2]);
    const y2 = Math.min(a[3], b[3]);

    const intersection =
        Math.max(0, x2 - x1) *
        Math.max(0, y2 - y1);

    const areaA =
        (a[2] - a[0]) * (a[3] - a[1]);

    const areaB =
        (b[2] - b[0]) * (b[3] - b[1]);

    return intersection /
        (areaA + areaB - intersection || 1);
}


function browserNMS(items, threshold = 0.6) {

    const sorted = [...items].sort(
        (a, b) => b.confidence - a.confidence
    );

    const selected = [];

    while (sorted.length && selected.length < 300) {

        const current = sorted.shift();

        selected.push(current);

        for (let i = sorted.length - 1; i >= 0; i--) {

            if (
                sorted[i].class === current.class &&
                browserIoU(
                    current.bbox,
                    sorted[i].bbox
                ) > threshold
            ) {
                sorted.splice(i, 1);
            }
        }
    }

    return selected;
}


// ==========================================
// YOLO DETECTION DECODER
// ==========================================

function decodeBrowserDetections(
    prediction,
    threshold = 0.5
) {

    const tensor =
        Object.values(prediction.output)[0];

    const dims = tensor.dims;
    const values = tensor.data;

    const classCount = prediction.classes.length;

    const expectedChannels = 4 + classCount;

    if (
        dims.length !== 3 ||
        dims[0] !== 1 ||
        dims[1] !== expectedChannels
    ) {

        throw new Error(
            "Unexpected model output: " +
            JSON.stringify(dims)
        );
    }

    const count = dims[2];

    const t = prediction.transform;

    const detections = [];

    for (let i = 0; i < count; i++) {

        let bestClass = 0;
        let bestScore = 0;

        for (let c = 0; c < classCount; c++) {

            const score =
                values[(4 + c) * count + i];

            if (score > bestScore) {

                bestScore = score;
                bestClass = c;
            }
        }

        if (bestScore < threshold) {
            continue;
        }

        const cx = values[i];

        const cy = values[count + i];

        const w = values[2 * count + i];

        const h = values[3 * count + i];

        const x1 = Math.max(
            0,
            (cx - w / 2 - t.padX) / t.ratio
        );

        const y1 = Math.max(
            0,
            (cy - h / 2 - t.padY) / t.ratio
        );

        const x2 = Math.min(
            t.width,
            (cx + w / 2 - t.padX) / t.ratio
        );

        const y2 = Math.min(
            t.height,
            (cy + h / 2 - t.padY) / t.ratio
        );

        if (x2 <= x1 || y2 <= y1) {
            continue;
        }

        detections.push({

            class: prediction.classes[bestClass],

            confidence: bestScore * 100,

            bbox: [x1, y1, x2, y2]
        });
    }

    return browserNMS(detections);
}


// ==========================================
// DRAW ANNOTATIONS
// ==========================================

function drawBrowserDetections(ctx, detections) {

    const colors = {

        healthy: "#22c55e",

        loser: "#f59e0b",

        salmonid: "#06b6d4",

        saithe: "#a855f7"
    };

    const fontSize = Math.max(
        14,
        Math.round(ctx.canvas.width / 65)
    );

    ctx.font = `bold ${fontSize}px Arial`;

    ctx.lineWidth = Math.max(
        2,
        ctx.canvas.width / 350
    );

    detections.forEach(item => {

        const [x1, y1, x2, y2] = item.bbox;

        const color =
            colors[item.class] || "#ffffff";

        ctx.strokeStyle = color;

        ctx.strokeRect(
            x1,
            y1,
            x2 - x1,
            y2 - y1
        );

        const label =
            readableLabel(item.class) +
            " " +
            item.confidence.toFixed(1) +
            "%";

        const labelWidth =
            ctx.measureText(label).width + 12;

        const labelY =
            Math.max(fontSize + 8, y1);

        ctx.fillStyle = color;

        ctx.fillRect(
            x1,
            labelY - fontSize - 8,
            labelWidth,
            fontSize + 8
        );

        ctx.fillStyle = "#000000";

        ctx.fillText(
            label,
            x1 + 6,
            labelY - 5
        );
    });
}


// ==========================================
// IMAGE LOADING
// ==========================================

async function loadBrowserImage(file) {

    const url = URL.createObjectURL(file);

    try {

        const image = new Image();

        image.src = url;

        await image.decode();

        return image;

    } finally {

        URL.revokeObjectURL(url);
    }
}


// ==========================================
// BROWSER AI ANALYSIS
// ==========================================

async function analyseMedia() {

    if (processing) {
        return;
    }

    if (!selectedFile) {

        notify("Upload an image first.");

        return;
    }

    const mode = selectedMode();

    if (getFileType(selectedFile) !== "image") {

        notify("Browser video integration is pending.");

        return;
    }

    if (!["group", "species"].includes(mode)) {

        notify(
            "This mode is pending browser integration."
        );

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

    setStatus(
        "mediaStatus",
        "Running AI directly in your browser..."
    );

    try {

        const image =
            await loadBrowserImage(selectedFile);

        const canvas =
            document.createElement("canvas");

        canvas.width = image.naturalWidth;

        canvas.height = image.naturalHeight;

        const ctx = canvas.getContext("2d");

        ctx.drawImage(image, 0, 0);

        const prediction =
            await AquaEngine.predict(mode, image);

        const detections =
            decodeBrowserDetections(prediction, 0.5);

        drawBrowserDetections(ctx, detections);

        const blob = await new Promise(
            (resolve, reject) => {

                canvas.toBlob(result => {

                    if (result) {
                        resolve(result);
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

        browserOutputURL =
            URL.createObjectURL(blob);

        const data = {

            status: "success",

            assessment_id: Date.now().toString(),

            analysis_mode: mode,

            media_type: "image",

            original: previewURL,

            processed: browserOutputURL,

            total_detections: detections.length,

            detections,

            health_findings: [],

            recommendations: [],

            limitations: [

                "Browser-based experimental screening.",

                "Detection confidence is not clinical certainty.",

                "No detection does not establish fish health."
            ],

            message:
                "Browser AI analysis completed."
        };

        if (mode === "group") {

            data.healthy_count =
                detections.filter(
                    item => item.class === "healthy"
                ).length;

            data.growth_stunted_count =
                detections.filter(
                    item => item.class === "loser"
                ).length;

            data.health_findings.push(

                `${data.healthy_count} normal growth patterns.`,

                `${data.growth_stunted_count} possible growth-stunted patterns.`
            );
        }

        if (mode === "species") {

            data.salmonid_count =
                detections.filter(
                    item => item.class === "salmonid"
                ).length;

            data.saithe_count =
                detections.filter(
                    item => item.class === "saithe"
                ).length;

            data.health_findings.push(

                `${data.salmonid_count} salmonid detections.`,

                `${data.saithe_count} saithe detections.`
            );
        }

        mediaResult = data;

        showMedia(
            $("processedPreview"),
            browserOutputURL,
            "image"
        );

        $("downloadMedia").href =
            browserOutputURL;

        $("downloadMedia").download =
            "AquaNexus_Analysis.png";

        $("downloadMedia").classList.remove(
            "disabled"
        );

        renderDetectionResults(data);

        updateHealth(data);

        $("progressBar").classList.remove("running");

        $("progressBar").style.width = "100%";

        setStatus("mediaStatus", data.message);

        notify("Browser AI analysis completed.");

    } catch (error) {

        console.error(error);

        $("progressBar").classList.remove("running");

        $("progressBar").style.width = "0%";

        setStatus(
            "mediaStatus",
            error.message,
            true
        );

        notify("Browser AI analysis failed.");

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
}

console.log("AquaNexus browser integration loaded.");
