
"use strict";

// AQUANEXUS WEB - CLASSIFICATION MODULE

async function runBrowserClassification(mode, image, ctx) {

    const predictions = await AquaEngine.classify(
        mode,
        image
    );

    if (!predictions.length) {
        throw new Error("No classification output.");
    }

    const best = predictions[0];

    const title = mode === "lice"
        ? "Sea lice screening"
        : "Experimental disease screening";

    const label = readableLabel(best.class);

    const confidence = best.confidence.toFixed(1);

    const width = ctx.canvas.width;
    const height = ctx.canvas.height;

    const fontSize = Math.max(
        12,
        Math.min(24, Math.round(width / 45))
    );

    const panelHeight = fontSize * 5;

    ctx.fillStyle = "rgba(0, 20, 30, 0.88)";

    ctx.fillRect(
        0,
        0,
        width,
        Math.min(panelHeight, height)
    );

    ctx.font = `bold ${fontSize}px Arial`;

    ctx.fillStyle = "#2dd4bf";

    ctx.fillText(
        title,
        12,
        fontSize * 1.3,
        width - 24
    );

    ctx.fillStyle = "#ffffff";

    ctx.fillText(
        label,
        12,
        fontSize * 2.6,
        width - 24
    );

    ctx.fillText(
        `Model score: ${confidence}%`,
        12,
        fontSize * 3.8,
        width - 24
    );

    const result = {

        label: best.class,

        confidence: best.confidence,

        probabilities: predictions
    };

    return result;
}


const previousBrowserAnalysis = analyseMedia;

analyseMedia = async function () {

    const mode = selectedMode();

    if (!["lice", "disease"].includes(mode)) {

        return previousBrowserAnalysis();
    }

    if (processing) {
        return;
    }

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

    setStatus(
        "mediaStatus",
        "Running browser classification..."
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

        const classification =
            await runBrowserClassification(
                mode,
                image,
                ctx
            );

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

        browserOutputURL =
            URL.createObjectURL(blob);

        const data = {

            status: "success",

            assessment_id: Date.now().toString(),

            analysis_mode: mode,

            media_type: "image",

            original: previewURL,

            processed: browserOutputURL,

            health_findings: [],

            recommendations: [],

            limitations: [],

            message:
                "Browser classification completed."
        };

        if (mode === "disease") {

            data.disease_classification =
                classification;

            data.disease_model = true;

            data.disease_validated_for_salmon =
                false;

            data.health_findings.push(

                "Experimental reference class: " +
                classification.label
            );

            data.limitations.push(

                "Trained on freshwater fish disease images.",

                "Not validated for Atlantic salmon.",

                "Classification is not a confirmed diagnosis."
            );
        }

        if (mode === "lice") {

            data.lice_classification =
                classification;

            data.lice_model = true;

            data.health_findings.push(

                "Sea lice image pattern: " +
                classification.label
            );

            data.limitations.push(

                "Image-level classification only.",

                "Does not locate or count parasites.",

                "A negative result does not exclude infestation."
            );
        }

        data.recommendations.push(

            "Verify results with an aquatic animal health professional."
        );

        mediaResult = data;

        showMedia(
            $("processedPreview"),
            browserOutputURL,
            "image"
        );

        $("downloadMedia").href =
            browserOutputURL;

        $("downloadMedia").download =
            `AquaNexus_${mode}_Analysis.png`;

        $("downloadMedia").classList.remove(
            "disabled"
        );

        renderDetectionResults(data);

        updateHealth(data);

        $("progressBar").classList.remove(
            "running"
        );

        $("progressBar").style.width = "100%";

        setStatus("mediaStatus", data.message);

        notify("Classification completed.");

    } catch (error) {

        console.error(error);

        $("progressBar").classList.remove(
            "running"
        );

        $("progressBar").style.width = "0%";

        setStatus(
            "mediaStatus",
            error.message,
            true
        );

        notify("Classification failed.");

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

console.log("AquaNexus classification module loaded.");
