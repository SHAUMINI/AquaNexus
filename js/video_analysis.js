
"use strict";

// AQUANEXUS WEB - VIDEO ANALYSIS ENGINE

const VIDEO_FPS = 2;
const VIDEO_MAX_DURATION = 60;
const VIDEO_MAX_WIDTH = 960;

function videoDelay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}


// ==========================================
// LOAD VIDEO
// ==========================================

async function loadBrowserVideo(file) {

    const video = document.createElement("video");

    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";

    const url = URL.createObjectURL(file);

    try {

        await new Promise((resolve, reject) => {

            video.onloadeddata = resolve;

            video.onerror = () => reject(
                new Error("Unsupported or damaged video.")
            );

            video.src = url;
        });

        if (!Number.isFinite(video.duration)) {

            throw new Error(
                "Unable to determine video duration."
            );
        }

        return { video, url };

    } catch (error) {

        URL.revokeObjectURL(url);

        throw error;
    }
}


// ==========================================
// SEEK TO VIDEO FRAME
// ==========================================

async function seekVideo(video, time) {

    if (
        Math.abs(video.currentTime - time) < 0.001 &&
        video.readyState >= 2
    ) {
        return;
    }

    await new Promise((resolve, reject) => {

        const timeout = setTimeout(() => {

            video.removeEventListener(
                "seeked", complete
            );

            reject(new Error("Video seek timed out."));

        }, 15000);

        function complete() {

            clearTimeout(timeout);

            resolve();
        }

        video.addEventListener(
            "seeked",
            complete,
            { once: true }
        );

        video.currentTime = time;
    });
}


// ==========================================
// ANALYSE INDIVIDUAL FRAME
// ==========================================

async function analyseVideoFrame(
    mode,
    image,
    ctx,
    totals
) {

    if (["species", "combined"].includes(mode)) {

        const prediction = await AquaEngine.predict(
            "species", image
        );

        const detections =
            decodeBrowserDetections(prediction);

        drawBrowserDetections(ctx, detections);

        totals.salmonid += detections.filter(
            item => item.class === "salmonid"
        ).length;

        totals.saithe += detections.filter(
            item => item.class === "saithe"
        ).length;
    }

    if (["group", "combined"].includes(mode)) {

        const prediction = await AquaEngine.predict(
            "group", image
        );

        const detections =
            decodeBrowserDetections(prediction);

        drawBrowserDetections(ctx, detections);

        totals.healthy += detections.filter(
            item => item.class === "healthy"
        ).length;

        totals.stunted += detections.filter(
            item => item.class === "loser"
        ).length;
    }

    if (["inspection", "combined"].includes(mode)) {

        const inspection =
            await runPhysicalInspection(image, ctx);

        totals.skin += inspection.skin_pixels;

        totals.scale += inspection.scale_loss_pixels;

        totals.topskin += inspection.topskin_pixels;

        if (inspection.scale_loss_percentage !== null) {

            totals.scalePercent +=
                inspection.scale_loss_percentage;

            totals.topPercent +=
                inspection.topskin_percentage;

            totals.validMasks++;
        }
    }

    if (["disease", "combined"].includes(mode)) {

        const predictions =
            await AquaEngine.classify("disease", image);

        const best = predictions[0];

        totals.disease[best.class] =
            (totals.disease[best.class] || 0) + 1;

        drawVideoLabel(
            ctx,
            "Experimental disease: " + best.class,
            1
        );
    }

    if (["lice", "combined"].includes(mode)) {

        const predictions =
            await AquaEngine.classify("lice", image);

        const best = predictions[0];

        totals.lice[best.class] =
            (totals.lice[best.class] || 0) + 1;

        drawVideoLabel(
            ctx,
            "Lice image class: " + best.class,
            2
        );
    }
}


// ==========================================
// VIDEO LABELS
// ==========================================

function drawVideoLabel(ctx, label, row) {

    const fontSize = Math.max(
        12,
        Math.round(ctx.canvas.width / 55)
    );

    const height = fontSize + 12;

    const y = ctx.canvas.height - row * height;

    ctx.fillStyle = "rgba(0, 20, 30, 0.85)";

    ctx.fillRect(
        0, y, ctx.canvas.width, height
    );

    ctx.font = `bold ${fontSize}px Arial`;

    ctx.fillStyle = "#ffffff";

    ctx.fillText(
        label,
        10,
        y + fontSize + 3,
        ctx.canvas.width - 20
    );
}


function summarizeVideoClasses(counts) {

    const entries = Object.entries(counts);

    const total = entries.reduce(
        (sum, item) => sum + item[1], 0
    );

    return entries
        .sort((a, b) => b[1] - a[1])
        .map(([label, count]) => ({

            label: `${label}: ${count}/${total} frames`

        }));
}


// ==========================================
// MAIN VIDEO PROCESSOR
// ==========================================

async function processBrowserVideo(file, mode) {

    if (
        !window.MediaRecorder ||
        !HTMLCanvasElement.prototype.captureStream
    ) {

        throw new Error(
            "Video export is unsupported. Use Chrome or Edge."
        );
    }

    const { video, url } =
        await loadBrowserVideo(file);

    let stream = null;
    let recorder = null;

    try {

        const duration = Math.min(
            video.duration,
            VIDEO_MAX_DURATION
        );

        const frameCount = Math.max(
            1,
            Math.ceil(duration * VIDEO_FPS)
        );

        const ratio = Math.min(
            1,
            VIDEO_MAX_WIDTH / video.videoWidth
        );

        const canvas = document.createElement("canvas");

        canvas.width = Math.max(
            2,
            Math.round(video.videoWidth * ratio / 2) * 2
        );

        canvas.height = Math.max(
            2,
            Math.round(video.videoHeight * ratio / 2) * 2
        );

        const ctx = canvas.getContext("2d");

        const source = document.createElement("canvas");

        source.width = canvas.width;
        source.height = canvas.height;

        const sourceCtx = source.getContext("2d");

        const totals = {

            healthy: 0,
            stunted: 0,
            salmonid: 0,
            saithe: 0,

            skin: 0,
            scale: 0,
            topskin: 0,

            scalePercent: 0,
            topPercent: 0,
            validMasks: 0,

            disease: {},
            lice: {}
        };

        const frames = [];

        // First analyse and store sampled frames.

        for (let i = 0; i < frameCount; i++) {

            const time = Math.min(
                i / VIDEO_FPS,
                Math.max(0, duration - 0.001)
            );

            await seekVideo(video, time);

            sourceCtx.drawImage(
                video,
                0,
                0,
                source.width,
                source.height
            );

            ctx.drawImage(source, 0, 0);

            await analyseVideoFrame(
                mode,
                source,
                ctx,
                totals
            );

            drawVideoLabel(
                ctx,
                `AquaNexus | Source time: ${time.toFixed(1)}s`,
                3
            );

            const blob = await new Promise(
                (resolve, reject) => {

                    canvas.toBlob(value => {

                        if (value) resolve(value);

                        else reject(
                            new Error("Frame export failed.")
                        );

                    }, "image/jpeg", 0.9);
                }
            );

            frames.push(blob);

            const percentage = Math.round(
                (i + 1) / frameCount * 80
            );

            $("progressBar").classList.remove("running");

            $("progressBar").style.width =
                percentage + "%";

            setStatus(
                "mediaStatus",
                `Analysing frame ${i + 1}/${frameCount}`
            );

            await videoDelay(0);
        }

        // Encode annotated frames as a WebM video.

        setStatus(
            "mediaStatus",
            "Encoding annotated video..."
        );

        const formats = [

            "video/webm;codecs=vp8",

            "video/webm;codecs=vp9",

            "video/webm"
        ];

        const mimeType = formats.find(
            type => MediaRecorder.isTypeSupported(type)
        );

        if (!mimeType) {

            throw new Error(
                "WebM recording is unsupported."
            );
        }

        const firstFrame =
            await createImageBitmap(frames[0]);

        ctx.drawImage(firstFrame, 0, 0);

        firstFrame.close();

        stream = canvas.captureStream(VIDEO_FPS);

        recorder = new MediaRecorder(stream, {

            mimeType,

            videoBitsPerSecond: 2500000
        });

        const chunks = [];

        const recording = new Promise(
            (resolve, reject) => {

                recorder.ondataavailable = event => {

                    if (event.data.size) {

                        chunks.push(event.data);
                    }
                };

                recorder.onerror = event => {

                    reject(
                        event.error ||
                        new Error("Recording failed.")
                    );
                };

                recorder.onstop = () => {

                    resolve(new Blob(chunks, {

                        type: "video/webm"
                    }));
                };
            }
        );

        recorder.start();

        for (let i = 0; i < frames.length; i++) {

            const bitmap =
                await createImageBitmap(frames[i]);

            ctx.drawImage(bitmap, 0, 0);

            bitmap.close();

            await videoDelay(1000 / VIDEO_FPS);

            $("progressBar").style.width =
                (80 + (i + 1) / frames.length * 20) + "%";

            setStatus(
                "mediaStatus",
                `Encoding frame ${i + 1}/${frames.length}`
            );
        }

        recorder.stop();

        const output = await recording;

        if (!output.size) {

            throw new Error("Empty video output.");
        }

        if (browserOutputURL) {

            URL.revokeObjectURL(browserOutputURL);
        }

        browserOutputURL =
            URL.createObjectURL(output);

        const data = {

            status: "success",

            assessment_id: Date.now().toString(),

            analysis_mode: mode,

            media_type: "video",

            original: previewURL,

            processed: browserOutputURL,

            frames_processed: frameCount,

            sampled_fps: VIDEO_FPS,

            analysed_duration: duration,

            health_findings: [

                `${frameCount} sampled frames analysed.`,

                `Analysed duration: ${duration.toFixed(1)} seconds.`
            ],

            recommendations: [

                "Review annotated frames and verify concerning findings."
            ],

            limitations: [

                "Frame detections are not unique fish counts.",

                "Video is sampled at two frames per second.",

                "Original audio is not retained.",

                "Only the first 60 seconds are analysed.",

                "AI screening is not a confirmed diagnosis."
            ],

            message: "Annotated video generated successfully."
        };

        if (["group", "combined"].includes(mode)) {

            data.healthy_frame_detections =
                totals.healthy;

            data.growth_stunted_frame_detections =
                totals.stunted;

            data.total_frame_detections =
                totals.healthy + totals.stunted;
        }

        if (["species", "combined"].includes(mode)) {

            data.salmonid_frame_detections =
                totals.salmonid;

            data.saithe_frame_detections =
                totals.saithe;

            if (mode === "species") {

                data.total_frame_detections =
                    totals.salmonid + totals.saithe;
            }
        }

        if (["inspection", "combined"].includes(mode)) {

            data.skin_pixels = totals.skin;

            data.scale_loss_pixels = totals.scale;

            data.topskin_pixels = totals.topskin;

            data.scale_loss_percentage =
                totals.validMasks

                    ? totals.scalePercent / totals.validMasks

                    : null;

            data.topskin_percentage =
                totals.validMasks

                    ? totals.topPercent / totals.validMasks

                    : null;

            data.limitations.push(

                "Pixel counts are summed across sampled frames.",

                "Area percentages are averages of frames with a detected skin reference."
            );
        }

        if (["disease", "combined"].includes(mode)) {

            data.disease_classification =
                summarizeVideoClasses(totals.disease);

            data.disease_validated_for_salmon = false;

            data.limitations.push(

                "Disease classifier is not validated for Atlantic salmon."
            );
        }

        if (["lice", "combined"].includes(mode)) {

            data.lice_classification =
                summarizeVideoClasses(totals.lice);

            data.limitations.push(

                "Lice classifications are image-level results, not parasite counts."
            );
        }

        if (mode === "combined") {

            data.limitations.push(

                "Total frame detections refer to the growth model only."
            );
        }

        return data;

    } finally {

        if (
            recorder &&
            recorder.state !== "inactive"
        ) {

            recorder.stop();
        }

        if (stream) {

            stream.getTracks().forEach(
                track => track.stop()
            );
        }

        video.pause();

        video.removeAttribute("src");

        video.load();

        URL.revokeObjectURL(url);
    }
}


// ==========================================
// CONNECT VIDEO TO EXISTING WEBSITE
// ==========================================

const previousImageAnalysis = analyseMedia;

analyseMedia = async function () {

    if (processing) return;

    if (!selectedFile) {

        notify("Upload an image or video first.");

        return;
    }

    if (getFileType(selectedFile) !== "video") {

        return previousImageAnalysis();
    }

    processing = true;

    resetMediaResult();

    $("analyseMediaBtn").disabled = true;
    $("clearMediaBtn").disabled = true;
    $("mediaInput").disabled = true;

    $("analyseMediaBtn").textContent =
        "Processing video...";

    document.querySelectorAll(
        'input[name="analysisMode"]'
    ).forEach(input => {

        input.disabled = true;
    });

    $("progressBar").classList.add("running");

    setStatus(
        "mediaStatus",
        "Preparing browser video analysis..."
    );

    try {

        const data = await processBrowserVideo(
            selectedFile,
            selectedMode()
        );

        mediaResult = data;

        showMedia(
            $("processedPreview"),
            data.processed,
            "video"
        );

        $("downloadMedia").href = data.processed;

        $("downloadMedia").download =
            "AquaNexus_Annotated_Video.webm";

        $("downloadMedia").classList.remove(
            "disabled"
        );

        renderDetectionResults(data);

        updateHealth(data);

        $("progressBar").classList.remove("running");

        $("progressBar").style.width = "100%";

        setStatus("mediaStatus", data.message);

        notify("Video analysis completed.");

    } catch (error) {

        console.error(error);

        $("progressBar").classList.remove("running");

        $("progressBar").style.width = "0%";

        setStatus(
            "mediaStatus",
            error.message,
            true
        );

        notify("Video processing failed.");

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

console.log("AquaNexus video analysis module loaded.");
