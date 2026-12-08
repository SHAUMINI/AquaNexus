
const AquaEngine = (() => {

    const MODEL_CONFIG = {
        species: {
            file: "species.onnx",
            size: 640,
            type: "detection",
            classes: ["salmonid", "saithe"]
        },

        group: {
            file: "group.onnx",
            size: 640,
            type: "detection",
            classes: ["healthy", "loser"]
        },

        scale: {
            file: "scale.onnx",
            size: 640,
            type: "segmentation",
            classes: ["scale_loss"]
        },

        skin: {
            file: "skin.onnx",
            size: 640,
            type: "segmentation",
            classes: ["skin"]
        },

        topskin: {
            file: "topskin.onnx",
            size: 640,
            type: "segmentation",
            classes: ["top_skin"]
        },

        lice: {
            file: "lice.onnx",
            size: 224,
            type: "classification",
            classes: ["negative", "positive"]
        },

        disease: {
            file: "disease.onnx",
            size: 224,
            type: "classification",
            classes: [
                "Bacterial Red disease",
                "Aeromoniasis",
                "Bacterial gill disease",
                "Saprolegniasis",
                "Healthy Fish",
                "Parasitic diseases",
                "White tail disease"
            ]
        }
    };

    const sessions = {};

    async function loadModel(name) {

        if (sessions[name]) {
            return sessions[name];
        }

        const config = MODEL_CONFIG[name];

        if (!config) {
            throw new Error("Unknown model: " + name);
        }

        console.log("Loading model:", name);

        sessions[name] = await ort.InferenceSession.create(
            "./models/" + config.file,
            {
                executionProviders: ["wasm"],
                graphOptimizationLevel: "all"
            }
        );

        return sessions[name];
    }

    async function initialize(onProgress = () => {}) {

        ort.env.wasm.numThreads = 1;

        const names = Object.keys(MODEL_CONFIG);

        let completed = 0;

        const results = [];

        for (const name of names) {

            try {

                await loadModel(name);

                results.push({
                    model: name,
                    status: "online"
                });

            } catch (error) {

                results.push({
                    model: name,
                    status: "failed",
                    error: error.message
                });

            }

            completed++;

            onProgress({
                model: name,
                completed,
                total: names.length,
                percentage: Math.round(
                    completed / names.length * 100
                )
            });
        }

        return results;
    }

    function preprocess(image, config) {

        const size = config.size;

        const canvas = document.createElement("canvas");

        canvas.width = size;
        canvas.height = size;

        const ctx = canvas.getContext("2d");

        const width =
            image.videoWidth ||
            image.naturalWidth ||
            image.width;

        const height =
            image.videoHeight ||
            image.naturalHeight ||
            image.height;

        if (!width || !height) {
            throw new Error("Invalid image dimensions");
        }

        let ratio;
        let padX = 0;
        let padY = 0;

        if (config.type === "classification") {

            ratio = size / Math.min(width, height);

            const newWidth = width * ratio;
            const newHeight = height * ratio;

            padX = (size - newWidth) / 2;
            padY = (size - newHeight) / 2;

            ctx.drawImage(
                image,
                padX,
                padY,
                newWidth,
                newHeight
            );

        } else {

            ratio = Math.min(
                size / width,
                size / height
            );

            const newWidth = Math.round(width * ratio);
            const newHeight = Math.round(height * ratio);

            padX = Math.round((size - newWidth) / 2);
            padY = Math.round((size - newHeight) / 2);

            ctx.fillStyle = "rgb(114,114,114)";
            ctx.fillRect(0, 0, size, size);

            ctx.drawImage(
                image,
                padX,
                padY,
                newWidth,
                newHeight
            );
        }

        const pixels = ctx.getImageData(
            0, 0, size, size
        ).data;

        const area = size * size;

        const data = new Float32Array(area * 3);

        for (let i = 0; i < area; i++) {

            data[i] = pixels[i * 4] / 255;

            data[area + i] =
                pixels[i * 4 + 1] / 255;

            data[area * 2 + i] =
                pixels[i * 4 + 2] / 255;
        }

        return {
            tensor: new ort.Tensor(
                "float32",
                data,
                [1, 3, size, size]
            ),
            ratio,
            padX,
            padY,
            width,
            height
        };
    }

    async function predict(name, image) {

        const config = MODEL_CONFIG[name];

        const session = await loadModel(name);

        const input = preprocess(image, config);

        const feeds = {};

        feeds[session.inputNames[0]] = input.tensor;

        const output = await session.run(feeds);

        return {
            model: name,
            type: config.type,
            classes: config.classes,
            output,
            transform: {
                ratio: input.ratio,
                padX: input.padX,
                padY: input.padY,
                width: input.width,
                height: input.height
            }
        };
    }

    async function classify(name, image) {

        const result = await predict(name, image);

        if (result.type !== "classification") {
            throw new Error("Not a classification model");
        }

        const tensor = Object.values(result.output)[0];

        const scores = Array.from(tensor.data);

        return scores.map((score, index) => ({
            class: result.classes[index],
            confidence: score * 100
        })).sort(
            (a, b) => b.confidence - a.confidence
        );
    }

    function status() {

        return {
            engine: "AquaVision Web V1",
            device: "Browser WASM",
            model_count: Object.keys(sessions).length,
            total_models: 7,
            models: Object.keys(sessions),
            status: Object.keys(sessions).length === 7
                ? "online"
                : "partial"
        };
    }

    return {
        initialize,
        loadModel,
        predict,
        classify,
        status,
        MODEL_CONFIG
    };

})();
