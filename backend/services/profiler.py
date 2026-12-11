from __future__ import annotations

import io
import json
from typing import Any

import openpyxl
import pandas as pd


def inspect_excel_sheets(content: bytes) -> list[str]:
    workbook = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    try:
        return list(workbook.sheetnames)
    finally:
        workbook.close()


def _cell_to_preserved_value(cell: openpyxl.cell.cell.Cell) -> Any:
    val = cell.value
    if val is None:
        return None
    # Preserve leading zeros when cell is stored as string or text format
    if isinstance(val, str):
        stripped = val.strip()
        return stripped if stripped != "" else None
    if hasattr(val, "isoformat"):
        return val.isoformat()[:10]
    if isinstance(val, (int, float)):
        # If openpyxl formatted as text '@' or integer with leading zeros in number_format
        fmt = getattr(cell, "number_format", "") or ""
        if isinstance(val, int) and fmt and set(fmt).issubset({"0"}) and len(fmt) > 1:
            return str(val).zfill(len(fmt))
        return val
    return str(val)


def parse_excel_sheet(content: bytes, sheet_name: str | None = None) -> dict[str, Any]:
    workbook = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    try:
        sheets = list(workbook.sheetnames)
        if not sheets:
            raise ValueError("Excel workbook contains no sheets.")
        target_sheet = sheet_name or sheets[0]
        if target_sheet not in sheets:
            raise ValueError(f"Sheet '{target_sheet}' not found in workbook.")

        ws = workbook[target_sheet]
        raw_rows = list(ws.iter_rows(values_only=False))
        non_empty_rows = [
            row for row in raw_rows if any(c.value is not None and str(c.value).strip() != "" for c in row)
        ]
        if len(non_empty_rows) < 2:
            raise ValueError(f"Sheet '{target_sheet}' must contain a header row and at least one data row.")

        headers = []
        seen: dict[str, int] = {}
        for idx, cell in enumerate(non_empty_rows[0]):
            raw_header = str(cell.value).strip() if cell.value is not None else ""
            base = raw_header or f"Column_{idx + 1}"
            count = seen.get(base, 0)
            seen[base] = count + 1
            headers.append(base if count == 0 else f"{base}_{count + 1}")

        records: list[dict[str, Any]] = []
        for row in non_empty_rows[1:]:
            record: dict[str, Any] = {}
            for idx, header in enumerate(headers):
                cell = row[idx] if idx < len(row) else None
                record[header] = _cell_to_preserved_value(cell) if cell is not None else None
            records.append(record)

        return {
            "sheet_name": target_sheet,
            "available_sheets": sheets,
            "columns": headers,
            "rows": records,
            "row_count": len(records),
        }
    finally:
        workbook.close()


def validate_and_score_telecom_batch(
    rows: list[dict[str, Any]],
    column_mapping: dict[str, str],
    model: Any,
    required_features: list[str],
    id_column: str | None = None,
) -> dict[str, Any]:
    valid_records: list[dict[str, Any]] = []
    valid_meta: list[dict[str, Any]] = []
    invalid_rows: list[dict[str, Any]] = []

    allowed_values: dict[str, set[str]] = {
        "gender": {"Female", "Male"},
        "Partner": {"Yes", "No"},
        "Dependents": {"Yes", "No"},
        "PhoneService": {"Yes", "No"},
        "MultipleLines": {"No", "No phone service", "Yes"},
        "InternetService": {"DSL", "Fiber optic", "No"},
        "OnlineSecurity": {"No", "Yes", "No internet service"},
        "OnlineBackup": {"No", "Yes", "No internet service"},
        "DeviceProtection": {"No", "Yes", "No internet service"},
        "TechSupport": {"No", "Yes", "No internet service"},
        "StreamingTV": {"No", "Yes", "No internet service"},
        "StreamingMovies": {"No", "Yes", "No internet service"},
        "Contract": {"Month-to-month", "One year", "Two year"},
        "PaperlessBilling": {"Yes", "No"},
        "PaymentMethod": {
            "Electronic check",
            "Mailed check",
            "Bank transfer (automatic)",
            "Credit card (automatic)",
        },
    }
    numeric_cols = {"SeniorCitizen", "tenure", "MonthlyCharges", "TotalCharges"}

    for row_index, raw in enumerate(rows, start=1):
        row_id = str(raw.get(id_column, "")).strip() if id_column else ""
        if not row_id:
            row_id = f"ROW-{row_index}"

        mapped: dict[str, Any] = {}
        reasons: list[str] = []

        for feat in required_features:
            source_col = column_mapping.get(feat, feat)
            val = raw.get(source_col)
            if val is None or str(val).strip() == "":
                if feat == "TotalCharges":
                    mapped[feat] = float("nan")
                else:
                    reasons.append(f"Missing {feat} (mapped from '{source_col}')")
                continue

            if feat in numeric_cols:
                try:
                    num = float(str(val).replace("$", "").replace(",", "").strip())
                    if num < 0:
                        reasons.append(f"{feat} must be >= 0 (got {val})")
                    elif feat == "SeniorCitizen" and int(num) not in (0, 1):
                        reasons.append(f"SeniorCitizen must be 0 or 1 (got {val})")
                    else:
                        mapped[feat] = int(num) if feat == "SeniorCitizen" else num
                except ValueError:
                    reasons.append(f"Invalid numeric {feat}: '{val}'")
            else:
                text = str(val).strip()
                allowed = allowed_values.get(feat)
                if allowed and text not in allowed:
                    # Case-insensitive normalization fallback
                    matched = next((a for a in allowed if a.lower() == text.lower()), None)
                    if matched is not None:
                        text = matched
                    else:
                        reasons.append(f"Unsupported {feat}: '{val}'")
                mapped[feat] = text

        if reasons:
            invalid_rows.append(
                {
                    "row_number": row_index,
                    "customerID": row_id,
                    "reasons": reasons,
                }
            )
        else:
            valid_records.append(mapped)
            valid_meta.append(
                {
                    "row_number": row_index,
                    "customerID": row_id,
                    "contract": mapped.get("Contract", ""),
                    "tenure": float(mapped.get("tenure", 0)),
                    "monthlyCharges": float(mapped.get("MonthlyCharges", 0)),
                }
            )

    predictions: list[dict[str, Any]] = []
    if valid_records:
        frame = pd.DataFrame(valid_records)[required_features]
        probs = model.predict_proba(frame)[:, 1]
        for meta, prob in zip(valid_meta, probs):
            p = float(min(1.0, max(0.0, prob)))
            tier = "High" if p >= 0.70 else ("Medium" if p >= 0.40 else "Low")
            predictions.append(
                {
                    **meta,
                    "riskScore": round(p, 6),
                    "riskTier": tier,
                }
            )
        predictions.sort(key=lambda item: (-item["riskScore"], item["customerID"]))

    return {
        "total_rows": len(rows),
        "valid_count": len(predictions),
        "invalid_count": len(invalid_rows),
        "predictions": predictions,
        "invalid_rows": invalid_rows,
    }
