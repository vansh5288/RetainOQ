from __future__ import annotations

import io
import json
import sqlite3
from pathlib import Path

import openpyxl
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.preprocessing.telco import FEATURES, validate_data
from backend.training.pipeline import save_full_customers, save_heldout_predictions


REAL_ARTIFACT_DIR = Path(__file__).resolve().parent.parent.parent / "artifacts"
REAL_DB_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "churn.db"
REAL_CSV_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "telco_churn.csv"


@pytest.fixture
def live_client(monkeypatch):
    if not (REAL_ARTIFACT_DIR / "model.joblib").exists() or not REAL_DB_PATH.exists():
        pytest.skip("Trained artifacts or database missing")
    monkeypatch.setenv("CHURN_ARTIFACT_DIR", str(REAL_ARTIFACT_DIR))
    monkeypatch.setenv("CHURN_DATABASE_PATH", str(REAL_DB_PATH))
    monkeypatch.setenv("CHURN_CSV_PATH", str(REAL_CSV_PATH))
    app = create_app()
    with TestClient(app) as client:
        yield client


VALID_PAYLOAD = {
    "gender": "Female",
    "SeniorCitizen": 0,
    "Partner": "No",
    "Dependents": "No",
    "tenure": 2,
    "PhoneService": "Yes",
    "MultipleLines": "No",
    "InternetService": "Fiber optic",
    "OnlineSecurity": "No",
    "OnlineBackup": "No",
    "DeviceProtection": "No",
    "TechSupport": "No",
    "StreamingTV": "Yes",
    "StreamingMovies": "Yes",
    "Contract": "Month-to-month",
    "PaperlessBilling": "Yes",
    "PaymentMethod": "Electronic check",
    "MonthlyCharges": 89.5,
    "TotalCharges": 179.0,
}


def test_validate_data_handles_blank_total_charges():
    df = pd.read_csv(REAL_CSV_PATH)
    cleaned = validate_data(df)
    assert len(cleaned) == 7043
    assert cleaned["TotalCharges"].isna().sum() == 11
    assert set(FEATURES).issubset(cleaned.columns)


def test_metrics_and_shap_artifacts_present(live_client):
    health = live_client.get("/api/health").json()
    assert health["ready"] is True
    assert health["shap_ready"] is True

    metrics = live_client.get("/api/model/metrics").json()
    assert metrics["test_size"] == 1409
    assert "previous_benchmark" in metrics
    assert len(metrics["model_comparisons"]) >= 4
    assert 0.0 <= metrics["winner_test_metrics"]["calibration_error"] <= 0.25

    shap_global = live_client.get("/api/explain/global").json()
    assert len(shap_global["global_importance"]) == 19
    assert "non_causal_note" in shap_global


def test_single_prediction_and_customer_explanation(live_client):
    pred = live_client.post("/api/predict", json=VALID_PAYLOAD)
    assert pred.status_code == 200
    body = pred.json()
    assert 0.0 <= body["riskScore"] <= 1.0
    assert "explanation" in body
    assert len(body["explanation"]["top_increasing_factors"]) >= 1

    # Inspect an actual customer from held-out set
    customers = live_client.get("/api/customers", params={"limit": 5, "scope": "heldout"}).json()
    assert customers["total"] == 1409
    cid = customers["customers"][0]["customerID"]
    exp = live_client.get(f"/api/explain/{cid}")
    assert exp.status_code == 200
    exp_body = exp.json()
    assert exp_body["customerID"] == cid
    assert len(exp_body["all_contributions"]) == 19


def test_batch_prediction_reports_invalid_rows_separately(live_client):
    bad_row = {**VALID_PAYLOAD, "customerID": "00123", "Contract": "InvalidPlan"}
    good_row = {**VALID_PAYLOAD, "customerID": "00456"}
    res = live_client.post(
        "/api/predict/batch",
        json={
            "rows": [good_row, bad_row],
            "column_mapping": {f: f for f in FEATURES},
            "id_column": "customerID",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["valid_count"] == 1
    assert body["invalid_count"] == 1
    assert body["predictions"][0]["customerID"] == "00456"
    assert body["invalid_rows"][0]["customerID"] == "00123"


def test_excel_sheet_inspection_and_leading_zero_preservation(live_client):
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = "Orders"
    ws1.append(["Customer_ID", "Sales"])
    ws1.append(["00123", 450.5])
    ws2 = wb.create_sheet("Summary")
    ws2.append(["Region", "Total"])
    ws2.append(["North", 1200])
    buf = io.BytesIO()
    wb.save(buf)
    xlsx_bytes = buf.getvalue()

    sheets_res = live_client.post(
        "/api/datasets/excel-sheets",
        files={"file": ("sample.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert sheets_res.status_code == 200
    assert sheets_res.json()["sheet_names"] == ["Orders", "Summary"]

    parse_res = live_client.post(
        "/api/datasets/parse-excel",
        files={"file": ("sample.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        data={"sheet_name": "Orders"},
    )
    assert parse_res.status_code == 200
    parsed = parse_res.json()
    assert parsed["sheet_name"] == "Orders"
    assert parsed["rows"][0]["Customer_ID"] == "00123"


def test_all_nine_sql_queries_execute_cleanly(live_client):
    queries_res = live_client.get("/api/sql/queries")
    assert queries_res.status_code == 200
    queries = queries_res.json()["queries"]
    assert len(queries) == 9

    for q in queries:
        run_res = live_client.get(f"/api/sql/run/{q['id']}")
        assert run_res.status_code == 200
        data = run_res.json()
        assert data["row_count"] >= 1
        assert len(data["columns"]) >= 2


def test_report_generation_endpoints(live_client):
    payload = {
        "datasetName": "telco_churn.csv",
        "datasetScope": "Held-out evaluation split",
        "activeFilter": "Contract: Month-to-month",
        "filteredRowCount": 100,
        "columnCount": 5,
        "completenessPct": 100.0,
        "duplicateRows": 0,
        "columnProfiles": [
            {"name": "MonthlyCharges", "type": "numeric", "validCount": 100, "missingCount": 0, "validPercent": 100.0, "min": 20.0, "max": 115.0, "outlierCount": 0}
        ],
        "modelMetrics": {"winner": "xgboost_classifier", "test_average_precision": 0.6598},
        "findings": ["Month-to-month contracts show elevated historical churn concentration."],
        "predictions": [
            {"customerId": "5178-LMXOP", "segment": "Month-to-month", "churnProbability": 0.85, "riskTier": "High", "salesValue": 95.0, "topDriver": "Month-to-month"}
        ],
    }

    csv_res = live_client.post("/api/reports/csv", json=payload)
    assert csv_res.status_code == 200
    assert "5178-LMXOP" in csv_res.text

    xlsx_res = live_client.post("/api/reports/excel", json=payload)
    assert xlsx_res.status_code == 200
    assert xlsx_res.content[:2] == b"PK"

    pdf_res = live_client.post("/api/reports/pdf", json=payload)
    assert pdf_res.status_code == 200
    assert pdf_res.content[:4] == b"%PDF"
