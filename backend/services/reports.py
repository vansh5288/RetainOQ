from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from typing import Any

import openpyxl
from openpyxl.styles import Font, PatternFill
from fpdf import FPDF, XPos, YPos


def _latin1_safe(text: Any) -> str:
    s = str(text if text is not None else "")
    replacements = {
        "\u2014": "-",
        "\u2013": "-",
        "\u2022": "*",
        "\u00b7": "|",
        "\u00d7": "x",
        "\u2265": ">=",
        "\u2264": "<=",
        "\u2019": "'",
        "\u2018": "'",
        "\u201c": '"',
        "\u201d": '"',
    }
    for src, dst in replacements.items():
        s = s.replace(src, dst)
    return s.encode("latin-1", "replace").decode("latin-1")


def build_predictions_csv(predictions: list[dict[str, Any]]) -> bytes:
    buf = io.StringIO()
    fieldnames = [
        "customer_id",
        "segment",
        "risk_score",
        "risk_tier",
        "primary_metric",
        "tenure_or_secondary",
        "top_driver",
    ]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for row in predictions:
        writer.writerow(
            {
                "customer_id": row.get("customerId", row.get("customerID", "")),
                "segment": row.get("segment", row.get("contract", "")),
                "risk_score": row.get("churnProbability", row.get("riskScore", "")),
                "risk_tier": row.get("riskTier", ""),
                "primary_metric": row.get("salesValue", row.get("monthlyCharges", "")),
                "tenure_or_secondary": row.get("quantityValue", row.get("tenure", "")),
                "top_driver": row.get("topDriver", ""),
            }
        )
    return buf.getvalue().encode("utf-8")


def build_excel_report(payload: dict[str, Any]) -> bytes:
    wb = openpyxl.Workbook()
    header_fill = PatternFill(start_color="006D70", end_color="006D70", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    # Sheet 1: Executive Summary
    ws_summary = wb.active
    ws_summary.title = "Executive Summary"
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    summary_rows = [
        ("Report Title", "RetainIQ Customer Churn & Data Analytics Summary"),
        ("Generated At", generated_at),
        ("Dataset", payload.get("datasetName", "Unknown")),
        ("Dataset Scope", payload.get("datasetScope", "")),
        ("Active Filter", payload.get("activeFilter", "All")),
        ("Filtered Row Count", payload.get("filteredRowCount", 0)),
        ("Total Columns", payload.get("columnCount", 0)),
        ("Data Quality Score (%)", payload.get("completenessPct", 100.0)),
        ("Duplicate Rows Detected", payload.get("duplicateRows", 0)),
    ]
    ws_summary.append(["Metric", "Value"])
    for cell in ws_summary[1]:
        cell.fill = header_fill
        cell.font = header_font
    for k, v in summary_rows:
        ws_summary.append([k, v])
    ws_summary.column_dimensions["A"].width = 30
    ws_summary.column_dimensions["B"].width = 55

    # Sheet 2: Column Quality & Statistics
    ws_quality = wb.create_sheet("Column Quality")
    q_headers = ["Column", "Type", "Valid Count", "Missing Count", "Valid %", "Mean", "Median", "Min", "Max", "Outliers (IQR)"]
    ws_quality.append(q_headers)
    for cell in ws_quality[1]:
        cell.fill = header_fill
        cell.font = header_font
    for col in payload.get("columnProfiles", []):
        ws_quality.append(
            [
                col.get("name"),
                col.get("type"),
                col.get("validCount"),
                col.get("missingCount"),
                col.get("validPercent"),
                col.get("mean"),
                col.get("median"),
                col.get("min"),
                col.get("max"),
                col.get("outlierCount", 0),
            ]
        )

    # Sheet 3: Model Performance (if available)
    ws_model = wb.create_sheet("Model Performance")
    model_metrics = payload.get("modelMetrics")
    if model_metrics:
        ws_model.append(["Metric", "Measured Value"])
        for cell in ws_model[1]:
            cell.fill = header_fill
            cell.font = header_font
        for k, v in model_metrics.items():
            ws_model.append([str(k), str(v)])
    else:
        ws_model.append(["Status", "Evaluation unavailable - actual ground-truth churn outcomes required."])

    # Sheet 4: High-Risk / Filtered Predictions
    ws_preds = wb.create_sheet("Predictions")
    p_headers = ["Customer ID", "Segment", "Risk Score", "Risk Tier", "Primary Metric", "Top Factor / Note"]
    ws_preds.append(p_headers)
    for cell in ws_preds[1]:
        cell.fill = header_fill
        cell.font = header_font
    for row in payload.get("predictions", [])[:1000]:
        ws_preds.append(
            [
                row.get("customerId", row.get("customerID", "")),
                row.get("segment", row.get("contract", "")),
                row.get("churnProbability", row.get("riskScore", "")),
                row.get("riskTier", ""),
                row.get("salesValue", row.get("monthlyCharges", "")),
                row.get("topDriver", ""),
            ]
        )

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def build_pdf_report(payload: dict[str, Any]) -> bytes:
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    # Header bar
    pdf.set_fill_color(0, 109, 112)
    pdf.rect(0, 0, 210, 28, "F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 16)
    pdf.set_xy(12, 7)
    pdf.cell(0, 8, _latin1_safe("RetainIQ - Analytics & Churn Report"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.set_x(12)
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    pdf.cell(0, 6, _latin1_safe(f"Generated: {generated_at}  |  Dataset: {payload.get('datasetName', 'N/A')}"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_text_color(23, 33, 43)
    pdf.set_y(35)

    def section_title(title: str) -> None:
        pdf.ln(3)
        pdf.set_font("Helvetica", "B", 12)
        pdf.set_text_color(0, 109, 112)
        pdf.cell(0, 7, _latin1_safe(title), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.set_draw_color(226, 232, 240)
        pdf.line(10, pdf.get_y(), 200, pdf.get_y())
        pdf.ln(2)
        pdf.set_text_color(23, 33, 43)
        pdf.set_font("Helvetica", "", 9.5)

    section_title("1. Dataset & Active Filter Scope")
    lines = [
        f"Dataset: {payload.get('datasetName', 'Unknown')}",
        f"Scope: {payload.get('datasetScope', 'Active session view')}",
        f"Active Filter: {payload.get('activeFilter', 'All')}",
        f"Filtered Records: {payload.get('filteredRowCount', 0):,}  |  Columns: {payload.get('columnCount', 0)}",
        f"Data Completeness: {payload.get('completenessPct', 100)}%  |  Duplicate Rows: {payload.get('duplicateRows', 0)}",
    ]
    for line in lines:
        pdf.cell(0, 5.5, _latin1_safe(line), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    section_title("2. Data Quality & Column Summary")
    profiles = payload.get("columnProfiles", [])[:12]
    if profiles:
        pdf.set_font("Helvetica", "B", 8.5)
        pdf.cell(52, 6, "Column", border=1)
        pdf.cell(26, 6, "Type", border=1)
        pdf.cell(22, 6, "Valid", border=1)
        pdf.cell(22, 6, "Missing", border=1)
        pdf.cell(22, 6, "Outliers", border=1)
        pdf.cell(46, 6, "Range / Top Value", border=1, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.set_font("Helvetica", "", 8.5)
        for col in profiles:
            range_str = (
                f"{col.get('min')} - {col.get('max')}"
                if col.get("type") == "numeric" and col.get("min") is not None
                else str(col.get("topValue") or "-")
            )
            pdf.cell(52, 5.5, _latin1_safe(str(col.get("name", ""))[:26]), border=1)
            pdf.cell(26, 5.5, _latin1_safe(col.get("type", "")), border=1)
            pdf.cell(22, 5.5, _latin1_safe(col.get("validCount", 0)), border=1)
            pdf.cell(22, 5.5, _latin1_safe(col.get("missingCount", 0)), border=1)
            pdf.cell(22, 5.5, _latin1_safe(col.get("outlierCount", 0)), border=1)
            pdf.cell(46, 5.5, _latin1_safe(range_str[:24]), border=1, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    section_title("3. Model Evaluation")
    model_metrics = payload.get("modelMetrics")
    if model_metrics:
        for key, val in model_metrics.items():
            pdf.cell(0, 5.5, _latin1_safe(f"{key}: {val}"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    else:
        pdf.multi_cell(
            0,
            5.5,
            _latin1_safe(
                "Evaluation unavailable - actual ground-truth churn outcomes are required to compute accuracy, precision, recall, ROC-AUC, or confusion matrices."
            ),
        )

    section_title("4. Risk Distribution & Findings")
    findings = payload.get("findings", [])
    if findings:
        for item in findings:
            pdf.multi_cell(0, 5.5, _latin1_safe(f"* {item}"))
    else:
        pdf.cell(0, 5.5, _latin1_safe("No additional statistical findings recorded for this view."), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    preds = payload.get("predictions", [])[:15]
    if preds:
        section_title("5. Top Ranked Records (Matching Active Filter)")
        pdf.set_font("Helvetica", "B", 8.5)
        pdf.cell(42, 6, "Customer ID", border=1)
        pdf.cell(38, 6, "Segment", border=1)
        pdf.cell(26, 6, "Risk Score", border=1)
        pdf.cell(24, 6, "Tier", border=1)
        pdf.cell(60, 6, "Primary Note", border=1, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.set_font("Helvetica", "", 8.5)
        for row in preds:
            score = row.get("churnProbability", row.get("riskScore", 0))
            pct = f"{float(score) * 100:.1f}%" if isinstance(score, (int, float)) and score <= 1 else str(score)
            pdf.cell(42, 5.5, _latin1_safe(str(row.get("customerId", row.get("customerID", "")))[:20]), border=1)
            pdf.cell(38, 5.5, _latin1_safe(str(row.get("segment", row.get("contract", "")))[:18]), border=1)
            pdf.cell(26, 5.5, _latin1_safe(pct), border=1)
            pdf.cell(24, 5.5, _latin1_safe(str(row.get("riskTier", ""))), border=1)
            pdf.cell(60, 5.5, _latin1_safe(str(row.get("topDriver", ""))[:32]), border=1, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    return bytes(pdf.output())
