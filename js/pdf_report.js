
"use strict";

// AQUANEXUS WEB - AQUAPASSPORT PDF ENGINE

generateReport = async function (event) {

    if (event) event.preventDefault();

    const farm = $("farmName").value.trim();
    const tank = $("tankId").value.trim();
    const operator = $("operatorName").value.trim();
    const notes = $("reportNotes").value.trim();

    if (!farm || !tank || !operator) {

        notify("Enter farm, tank and operator information.");
        return;
    }

    if (processing) {

        notify("Wait for AI analysis to finish.");
        return;
    }

    if (!mediaResult && !waterResult) {

        notify("Complete at least one assessment first.");
        return;
    }

    $("reportBtn").disabled = true;

    $("reportBtn").textContent = "Generating PDF...";

    setStatus(
        "reportStatus",
        "Preparing AquaPassport report..."
    );

    try {

        if (!window.jspdf) {

            throw new Error("PDF library is unavailable.");
        }

        const { jsPDF } = window.jspdf;

        const doc = new jsPDF({
            orientation: "portrait",
            unit: "mm",
            format: "a4"
        });

        const pageWidth = 210;
        const pageHeight = 297;

        const margin = 16;
        const contentWidth = pageWidth - margin * 2;

        const teal = [0, 115, 115];
        const navy = [7, 30, 43];
        const grey = [85, 100, 110];

        let y = 0;


        // ======================================
        // PAGE HEADER
        // ======================================

        function pageHeader() {

            doc.setFillColor(...navy);

            doc.rect(
                0, 0, pageWidth, 32, "F"
            );

            doc.setTextColor(255, 255, 255);

            doc.setFont("helvetica", "bold");

            doc.setFontSize(23);

            doc.text("AquaNexus", margin, 14);

            doc.setFontSize(10);

            doc.setFont("helvetica", "normal");

            doc.text(
                "AQUAPASSPORT | AQUATIC INTELLIGENCE",
                margin,
                23
            );

            y = 43;
        }


        function ensureSpace(height) {

            if (y + height > pageHeight - 22) {

                doc.addPage();

                pageHeader();
            }
        }


        function section(title) {

            ensureSpace(20);

            doc.setFillColor(232, 246, 245);

            doc.roundedRect(
                margin,
                y,
                contentWidth,
                10,
                2,
                2,
                "F"
            );

            doc.setTextColor(...teal);

            doc.setFont("helvetica", "bold");

            doc.setFontSize(12);

            doc.text(title, margin + 4, y + 6.5);

            y += 16;
        }


        function paragraph(value) {

            doc.setFont("helvetica", "normal");

            doc.setFontSize(10);

            doc.setTextColor(...grey);

            const lines = doc.splitTextToSize(
                String(value ?? "Not assessed"),
                contentWidth
            );

            for (const line of lines) {

                ensureSpace(6);

                doc.text(line, margin, y);

                y += 5;
            }

            y += 3;
        }


        function field(label, value) {

            paragraph(
                `${label}: ${value ?? "Not assessed"}`
            );
        }


        function list(items) {

            if (!Array.isArray(items)) return;

            items.forEach(item => {

                paragraph("- " + String(item));
            });
        }


        function percentage(value) {

            if (
                value === null ||
                value === undefined
            ) {

                return "Not available";
            }

            return Number(value).toFixed(2) + "%";
        }


        function classification(title, result) {

            if (!result) return;

            if (Array.isArray(result)) {

                paragraph(title);

                result.forEach(item => {

                    paragraph(
                        item.label ||
                        item.class ||
                        JSON.stringify(item)
                    );
                });

                return;
            }

            field(
                title,
                readableLabel(
                    result.label ||
                    result.class ||
                    "Unknown"
                )
            );

            if (result.confidence !== undefined) {

                field(
                    "Model score",
                    percentage(result.confidence)
                );
            }

            if (Array.isArray(result.probabilities)) {

                result.probabilities.forEach(item => {

                    field(
                        readableLabel(item.class),
                        percentage(item.confidence)
                    );
                });
            }
        }


        // ======================================
        // IMAGE ATTACHMENT
        // ======================================

        async function addReportImage(url, title) {

            if (!url) return;

            try {

                const image = new Image();

                image.src = url;

                await image.decode();

                const canvas =
                    document.createElement("canvas");

                const scale = Math.min(
                    1,
                    1200 / Math.max(
                        image.naturalWidth,
                        image.naturalHeight
                    )
                );

                canvas.width = Math.max(
                    1,
                    Math.round(image.naturalWidth * scale)
                );

                canvas.height = Math.max(
                    1,
                    Math.round(image.naturalHeight * scale)
                );

                const ctx = canvas.getContext("2d");

                ctx.fillStyle = "#ffffff";

                ctx.fillRect(
                    0, 0, canvas.width, canvas.height
                );

                ctx.drawImage(
                    image,
                    0,
                    0,
                    canvas.width,
                    canvas.height
                );

                const imageRatio =
                    canvas.width / canvas.height;

                const width = Math.min(
                    contentWidth,
                    100 * imageRatio
                );

                const height = width / imageRatio;

                ensureSpace(height + 18);

                paragraph(title);

                doc.addImage(
                    canvas.toDataURL("image/jpeg", 0.9),
                    "JPEG",
                    margin + (contentWidth - width) / 2,
                    y,
                    width,
                    height
                );

                y += height + 10;

            } catch (error) {

                paragraph(
                    title + ": Image could not be embedded."
                );
            }
        }


        // ======================================
        // REPORT INFORMATION
        // ======================================

        pageHeader();

        doc.setFont("helvetica", "bold");

        doc.setFontSize(19);

        doc.setTextColor(...navy);

        doc.text(
            "Aquatic Assessment Report",
            margin,
            y
        );

        y += 10;

        paragraph(
            "Experimental AI screening and environmental assessment."
        );

        section("01 | Assessment information");

        field("Farm / organisation", farm);

        field("Tank / location", tank);

        field("Operator", operator);

        field(
            "Generated",
            new Date().toLocaleString()
        );

        field(
            "Processing engine",
            "AquaVision Web - ONNX Runtime"
        );

        field(
            "Loaded AI models",
            AquaEngine.status().model_count
        );

        field(
            "Processing device",
            "Browser WASM"
        );


        // ======================================
        // AI SCREENING RESULTS
        // ======================================

        section("02 | AquaVision AI screening");

        if (mediaResult) {

            const data = mediaResult;

            field(
                "Assessment ID",
                data.assessment_id
            );

            field(
                "Analysis mode",
                modes[data.analysis_mode]?.name ||
                data.analysis_mode
            );

            field(
                "Media type",
                data.media_type
            );

            const metrics = [

                ["Total detections",
                    data.total_detections],

                ["Normal growth detections",
                    data.healthy_count],

                ["Possible growth-stunted detections",
                    data.growth_stunted_count],

                ["Salmonid detections",
                    data.salmonid_count],

                ["Saithe detections",
                    data.saithe_count],

                ["Frames processed",
                    data.frames_processed],

                ["Total frame detections",
                    data.total_frame_detections],

                ["Normal growth frame detections",
                    data.healthy_frame_detections],

                ["Growth-stunted frame detections",
                    data.growth_stunted_frame_detections],

                ["Salmonid frame detections",
                    data.salmonid_frame_detections],

                ["Saithe frame detections",
                    data.saithe_frame_detections],

                ["Skin pixels",
                    data.skin_pixels],

                ["Possible scale-loss pixels",
                    data.scale_loss_pixels],

                ["Upper skin pixels",
                    data.topskin_pixels]
            ];

            metrics.forEach(([label, value]) => {

                if (
                    value !== undefined &&
                    value !== null
                ) {

                    field(label, value);
                }
            });

            if (
                data.scale_loss_percentage !== undefined
            ) {

                field(
                    "Estimated scale-loss area",
                    percentage(data.scale_loss_percentage)
                );
            }

            if (
                data.topskin_percentage !== undefined
            ) {

                field(
                    "Estimated upper skin area",
                    percentage(data.topskin_percentage)
                );
            }

            classification(
                "Experimental disease screening",
                data.disease_classification
            );

            classification(
                "Sea lice screening",
                data.lice_classification
            );

            if (data.media_type === "video") {

                field(
                    "Sampling rate",
                    `${data.sampled_fps ?? 2} FPS`
                );

                field(
                    "Analysed duration",
                    `${data.analysed_duration ?? "Unknown"} seconds`
                );

                paragraph(
                    "Frame detections are not unique fish counts."
                );
            }

            if (Array.isArray(data.detections)) {

                section("Individual growth / object detections");

                data.detections.forEach((item, index) => {

                    field(
                        `${index + 1}. ${readableLabel(item.class)}`,
                        percentage(item.confidence)
                    );
                });
            }

            if (Array.isArray(data.species_detections)) {

                section("Individual species detections");

                data.species_detections.forEach((item, index) => {

                    field(
                        `${index + 1}. ${readableLabel(item.class)}`,
                        percentage(item.confidence)
                    );
                });
            }

        } else {

            paragraph("AI screening was not performed.");
        }


        // ======================================
        // VISUAL EVIDENCE
        // ======================================

        if (mediaResult?.media_type === "image") {

            section("03 | Visual evidence");

            await addReportImage(
                mediaResult.original,
                "Original image"
            );

            await addReportImage(
                mediaResult.processed,
                "AI annotated image"
            );

        } else if (mediaResult?.media_type === "video") {

            section("03 | Visual evidence");

            paragraph(
                "The annotated video is available separately through the AquaVision download option."
            );
        }


        // ======================================
        // HEALTH FINDINGS
        // ======================================

        section("04 | AquaHealth observations");

        if (mediaResult) {

            field(
                "Screening status",
                $("fishHealth").textContent
            );

            list(mediaResult.health_findings);

            list(mediaResult.recommendations);

        } else {

            paragraph("No visual assessment available.");
        }


        // ======================================
        // WATER QUALITY
        // ======================================

        section("05 | AquaSense water assessment");

        if (waterResult) {

            field(
                "Measurement source",
                waterResult.source
            );

            field(
                "Reference range compliance",
                percentage(waterResult.score)
            );

            field(
                "Assessment status",
                waterResult.status
            );

            const widths = [49, 31, 37, 27, 34];

            const headers = [

                "Parameter",
                "Reading",
                "Range",
                "Unit",
                "Status"
            ];

            function waterHeader() {

                ensureSpace(18);

                doc.setFillColor(...navy);

                doc.rect(
                    margin, y, contentWidth, 9, "F"
                );

                doc.setTextColor(255, 255, 255);

                doc.setFont("helvetica", "bold");

                doc.setFontSize(8);

                let x = margin;

                headers.forEach((header, i) => {

                    doc.text(header, x + 2, y + 6);

                    x += widths[i];
                });

                y += 9;
            }

            waterHeader();

            waterResult.parameters.forEach((item, index) => {

                const values = [

                    item.name,

                    String(item.value),

                    `${item.min} - ${item.max}`,

                    item.unit,

                    item.status
                ];

                doc.setFont("helvetica", "normal");

                doc.setFontSize(8);

                const cells = values.map(
                    (value, i) => doc.splitTextToSize(
                        String(value),
                        widths[i] - 4
                    )
                );

                const rowHeight = Math.max(
                    10,
                    Math.max(...cells.map(c => c.length)) * 4 + 4
                );

                if (y + rowHeight > pageHeight - 22) {

                    doc.addPage();

                    pageHeader();

                    waterHeader();
                }

                doc.setFont("helvetica", "normal");

                doc.setFontSize(8);

                doc.setFillColor(
                    ...(index % 2 === 0
                        ? [240, 248, 248]
                        : [255, 255, 255])
                );

                doc.rect(
                    margin,
                    y,
                    contentWidth,
                    rowHeight,
                    "F"
                );

                let x = margin;

                cells.forEach((lines, i) => {

                    if (i === 4) {

                        doc.setTextColor(
                            ...(item.status === "Normal"
                                ? [0, 120, 70]
                                : [180, 55, 35])
                        );

                    } else {

                        doc.setTextColor(...navy);
                    }

                    doc.text(lines, x + 2, y + 5);

                    x += widths[i];
                });

                y += rowHeight;
            });

            y += 8;

            paragraph(
                "Readings are manually simulated. Range compliance is not a validated water-safety score."
            );

        } else {

            paragraph("Water quality was not assessed.");
        }


        // ======================================
        // AQUAFUSION
        // ======================================

        section("06 | AquaFusion integrated assessment");

        if (fusionResult) {

            field(
                "Integrated status",
                fusionResult.status
            );

            field(
                "Environmental compliance",
                percentage(fusionResult.waterScore)
            );

            list(fusionResult.findings);

        } else {

            paragraph(
                "Integrated assessment was not generated."
            );
        }


        // ======================================
        // RECOMMENDATIONS
        // ======================================

        section("07 | Recommendations");

        list(mediaResult?.recommendations);

        if (waterResult) {

            waterResult.parameters
                .filter(item => item.status !== "Normal")
                .forEach(item => {

                    paragraph(

                        `Review ${item.name}: simulated value ` +

                        `${item.value} ${item.unit}, ` +

                        `outside selected range ` +

                        `${item.min} - ${item.max}.`
                    );
                });
        }

        paragraph(
            "Verify concerning results with a qualified aquatic animal health professional."
        );


        // ======================================
        // LIMITATIONS
        // ======================================

        section("08 | Model and assessment limitations");

        list(mediaResult?.limitations);

        list([

            "AI predictions are experimental screening outputs.",

            "Disease classification has not been validated for Atlantic salmon.",

            "Sea lice classification does not establish parasite count or infestation severity.",

            "No detection does not prove that fish are healthy.",

            "Simulated water measurements are not live sensor readings.",

            "AquaFusion does not establish causation.",

            "Independent biological assessment is required."
        ]);


        // ======================================
        // OPERATOR NOTES
        // ======================================

        section("09 | Operator notes");

        paragraph(notes || "No additional notes.");


        // ======================================
        // PAGE FOOTERS
        // ======================================

        const totalPages =
            doc.internal.getNumberOfPages();

        for (let i = 1; i <= totalPages; i++) {

            doc.setPage(i);

            doc.setDrawColor(200, 220, 220);

            doc.line(
                margin,
                280,
                pageWidth - margin,
                280
            );

            doc.setFont("helvetica", "normal");

            doc.setFontSize(8);

            doc.setTextColor(...grey);

            doc.text(
                "AquaNexus | SDG 14 - Life Below Water",
                margin,
                286
            );

            doc.text(
                `Page ${i} of ${totalPages}`,
                pageWidth - margin,
                286,
                { align: "right" }
            );
        }


        // ======================================
        // DOWNLOAD PDF
        // ======================================

        const date = new Date()
            .toISOString()
            .slice(0, 10);

        doc.save(
            `AquaNexus_AquaPassport_${date}.pdf`
        );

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

        console.error(error);

        setStatus(
            "reportStatus",
            error.message,
            true
        );

        notify("PDF generation failed.");

    } finally {

        $("reportBtn").disabled = false;

        $("reportBtn").textContent =
            "Generate PDF report ↓";
    }
};

console.log("AquaPassport PDF engine loaded.");
