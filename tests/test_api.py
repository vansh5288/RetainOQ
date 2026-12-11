from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import joblib
import pytest
from fastapi.testclient import TestClient
from sklearn.dummy import DummyClassifier

from backend.app import create_app


def make_artifacts(tmp_path: Path):
    artifacts = tmp_path / "artifacts"
    artifacts.mkdir()
    model = DummyClassifier(strategy="constant", constant=1)
    model.fit([[0], [1]], [0, 1])
    joblib.dump(model, artifacts / "model.joblib")
    (artifacts / "feature_schema.json").write_text(json.dumps({
        "model_version": "test-v1",
        "features": ["Contract", "tenure"],
    }))
    (artifacts / "metrics.json").write_text(json.dumps({
        "model_version": "test-v1",
        "winner": "test",
        "test_size": 3,
        "features_used": ["Contract", "tenure"],
    }))
    database = tmp_path / "churn.db"
    with sqlite3.connect(database) as connection:
        connection.execute(
            """
            CREATE TABLE heldout_predictions (
                customer_id TEXT PRIMARY KEY,
                contract TEXT NOT NULL,
                tenure REAL NOT NULL,
                monthly_charges REAL NOT NULL,
                historical_churn INTEGER NOT NULL,
                risk_score REAL NOT NULL
            )
            """
        )
        connection.executemany(
            "INSERT INTO heldout_predictions VALUES (?, ?, ?, ?, ?, ?)",
            [
                ("A", "Month-to-month", 1, 70, 1, 0.8),
                ("B", "Month-to-month", 2, 80, 0, 0.8),
                ("C", "Two year", 20, 40, 0, 0.5),
            ],
        )
    return artifacts, database


@pytest.fixture
def client(tmp_path: Path, monkeypatch):
    artifacts, database = make_artifacts(tmp_path)
    monkeypatch.setenv("CHURN_ARTIFACT_DIR", str(artifacts))
    monkeypatch.setenv("CHURN_DATABASE_PATH", str(database))
    monkeypatch.setenv("CHURN_CSV_PATH", str(tmp_path / "missing.csv"))
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


VALID_REQUEST = {
    "gender": "Female",
    "SeniorCitizen": 0,
    "Partner": "Yes",
    "Dependents": "No",
    "tenure": 12,
    "PhoneService": "Yes",
    "MultipleLines": "No",
    "InternetService": "DSL",
    "OnlineSecurity": "No",
    "OnlineBackup": "Yes",
    "DeviceProtection": "No",
    "TechSupport": "No",
    "StreamingTV": "Yes",
    "StreamingMovies": "No",
    "Contract": "Month-to-month",
    "PaperlessBilling": "Yes",
    "PaymentMethod": "Electronic check",
    "MonthlyCharges": 70,
    "TotalCharges": 840,
}


def test_prediction_validation_rejects_extra_and_invalid_values(client):
    invalid = {**VALID_REQUEST, "customerID": "NOT-ALLOWED"}
    assert client.post("/api/predict", json=invalid).status_code == 422
    invalid = {**VALID_REQUEST, "Contract": "Unsupported"}
    assert client.post("/api/predict", json=invalid).status_code == 422


def test_contract_filtering_before_ranking(client):
    response = client.get("/api/retention", params={"contract": "Month-to-month", "budget": 100})
    assert response.status_code == 200
    body = response.json()
    assert body["segment_size"] == 2
    assert [customer["customerID"] for customer in body["customers"]] == ["A", "B"]


def test_deterministic_ties_and_budget_larger_than_segment(client):
    response = client.get("/api/retention", params={"contract": "all", "budget": 100})
    body = response.json()
    assert [customer["customerID"] for customer in body["customers"][:2]] == ["A", "B"]
    assert body["returned_count"] == 3
    assert body["segment_historical_churn_count"] == 1


def test_missing_customer_and_missing_artifacts(tmp_path: Path, monkeypatch):
    _, database = make_artifacts(tmp_path)
    monkeypatch.setenv("CHURN_ARTIFACT_DIR", str(tmp_path / "missing"))
    monkeypatch.setenv("CHURN_DATABASE_PATH", str(database))
    app = create_app()
    with TestClient(app) as test_client:
        assert test_client.get("/api/health").json()["model_ready"] is False
        assert test_client.post("/api/predict", json=VALID_REQUEST).status_code == 503
        assert test_client.get("/api/customers/UNKNOWN").status_code == 404


def test_invalid_budget_and_contract(client):
    assert client.get("/api/retention", params={"contract": "all", "budget": 0}).status_code == 422
    assert client.get("/api/retention", params={"contract": "Bad", "budget": 10}).status_code == 400


def test_historical_outcome_not_used_by_ranker():
    from backend.app import rank_rows
    rows = [
        {"customer_id": "Z", "contract": "One year", "risk_score": 0.7, "historical_churn": 0},
        {"customer_id": "A", "contract": "One year", "risk_score": 0.7, "historical_churn": 1},
        {"customer_id": "LOW", "contract": "One year", "risk_score": 0.2, "historical_churn": 1},
    ]
    selected, _ = rank_rows(rows, "One year", 2)
    assert [row["customer_id"] for row in selected] == ["A", "Z"]
