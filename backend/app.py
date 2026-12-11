from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path
from typing import Literal

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from .training import (
    CATEGORICAL_FEATURES,
    DEFAULT_ARTIFACT_DIR,
    DEFAULT_DATABASE,
    DEFAULT_CSV,
    NUMERIC_FEATURES,
)


YES_NO = Literal["Yes", "No"]
GENDER = Literal["Female", "Male"]
CONTRACT = Literal["Month-to-month", "One year", "Two year"]


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    gender: GENDER
    SeniorCitizen: Literal[0, 1]
    Partner: YES_NO
    Dependents: YES_NO
    tenure: float = Field(ge=0)
    PhoneService: YES_NO
    MultipleLines: Literal["No", "No phone service", "Yes"]
    InternetService: Literal["DSL", "Fiber optic", "No"]
    OnlineSecurity: Literal["No", "Yes", "No internet service"]
    OnlineBackup: Literal["No", "Yes", "No internet service"]
    DeviceProtection: Literal["No", "Yes", "No internet service"]
    TechSupport: Literal["No", "Yes", "No internet service"]
    StreamingTV: Literal["No", "Yes", "No internet service"]
    StreamingMovies: Literal["No", "Yes", "No internet service"]
    Contract: CONTRACT
    PaperlessBilling: YES_NO
    PaymentMethod: Literal[
        "Electronic check", "Mailed check",
        "Bank transfer (automatic)", "Credit card (automatic)",
    ]
    MonthlyCharges: float = Field(ge=0)
    TotalCharges: float = Field(ge=0)


def environment_paths() -> tuple[Path, Path, Path]:
    artifact_dir = Path(os.getenv("CHURN_ARTIFACT_DIR", DEFAULT_ARTIFACT_DIR))
    database_path = Path(os.getenv("CHURN_DATABASE_PATH", DEFAULT_DATABASE))
    csv_path = Path(os.getenv("CHURN_CSV_PATH", DEFAULT_CSV))
    return artifact_dir, database_path, csv_path


def database_ready(database_path: Path) -> bool:
    try:
        with sqlite3.connect(database_path) as connection:
            row = connection.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='heldout_predictions'"
            ).fetchone()
            return row is not None
    except sqlite3.Error:
        return False


def rank_rows(rows: list[dict], contract: str, budget: int) -> tuple[list[dict], dict]:
    segment = [row for row in rows if contract == "all" or row["contract"] == contract]
    segment.sort(key=lambda row: (-float(row["risk_score"]), str(row["customer_id"])))
    selected = segment[:budget]
    churn_count = sum(int(row["historical_churn"]) for row in segment)
    selected_churn_count = sum(int(row["historical_churn"]) for row in selected)
    segment_churn_rate = (churn_count / len(segment)) if segment else 0.0
    selected_churn_rate = (selected_churn_count / len(selected)) if selected else 0.0
    summary = {
        "segment_size": len(segment),
        "segment_historical_churn_count": int(churn_count),
        "segment_historical_churn_rate": float(segment_churn_rate),
        "historical_churn_count": int(selected_churn_count),
        "historical_churn_rate": float(selected_churn_rate),
    }
    return selected, summary


def create_app() -> FastAPI:
    artifact_dir, database_path, csv_path = environment_paths()
    origins = [
        origin.strip()
        for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",")
        if origin.strip()
    ]
    app = FastAPI(title="Customer Churn API", version="1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.artifact_dir = artifact_dir
    app.state.database_path = database_path
    app.state.csv_path = csv_path
    app.state.model = None
    app.state.metrics = None
    app.state.feature_schema = None
    app.state.model_ready = False
    app.state.load_error = None

    @app.on_event("startup")
    def load_artifacts() -> None:
        try:
            model_path = artifact_dir / "model.joblib"
            metrics_path = artifact_dir / "metrics.json"
            schema_path = artifact_dir / "feature_schema.json"
            if not model_path.exists():
                app.state.load_error = f"Missing model artifact: {model_path}"
                return
            if not metrics_path.exists() or not schema_path.exists():
                app.state.load_error = "Missing metrics or feature schema artifact"
                return
            app.state.model = joblib.load(model_path)
            app.state.metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
            app.state.feature_schema = json.loads(schema_path.read_text(encoding="utf-8"))
            app.state.model_ready = True
            app.state.load_error = None
        except Exception as exc:
            app.state.load_error = f"Could not load model artifacts: {exc}"
            app.state.model_ready = False

    def require_model() -> None:
        if not app.state.model_ready:
            raise HTTPException(status_code=503, detail=app.state.load_error or "Model artifacts are unavailable")

    @app.get("/api/health")
    def health() -> dict:
        db_ready = database_ready(database_path)
        api_ready = True
        return {
            "api_ready": api_ready,
            "model_ready": app.state.model_ready,
            "database_ready": db_ready,
            "ready": api_ready and app.state.model_ready and db_ready,
            "detail": app.state.load_error,
        }

    @app.get("/api/overview")
    def overview() -> dict:
        if not csv_path.exists():
            raise HTTPException(status_code=503, detail=f"Historical dataset not found: {csv_path}")
        df = pd.read_csv(csv_path)
        required = {"customerID", "Contract", "Churn"}
        missing = sorted(required.difference(df.columns))
        if missing:
            raise HTTPException(status_code=503, detail=f"Historical dataset is missing columns: {', '.join(missing)}")
        y = df["Churn"]
        total = int(len(df))
        churned = int((y == "Yes").sum())
        by_contract = []
        for contract in ["Month-to-month", "One year", "Two year"]:
            subset = df[df["Contract"] == contract]
            count = int(len(subset))
            left = int((subset["Churn"] == "Yes").sum())
            by_contract.append({
                "contract": contract,
                "customer_count": count,
                "historical_churn_count": left,
                "historical_churn_rate": float(left / count) if count else 0.0,
            })
        return {
            "dataset": f"full {csv_path.name}",
            "dataset_scope": "complete historical CSV; all customers",
            "total_customers": total,
            "historical_churn_count": churned,
            "historical_churn_rate": float(churned / total) if total else 0.0,
            "by_contract": by_contract,
        }

    @app.get("/api/retention")
    def retention(
        contract: str = Query("all"),
        budget: int = Query(100, ge=1),
    ) -> dict:
        if contract not in {"all", "Month-to-month", "One year", "Two year"}:
            raise HTTPException(status_code=400, detail="Unsupported contract value")
        if not database_ready(database_path):
            raise HTTPException(status_code=503, detail="Held-out customer database is unavailable")
        with sqlite3.connect(database_path) as connection:
            connection.row_factory = sqlite3.Row
            raw = connection.execute(
                """
                SELECT customer_id, contract, tenure, monthly_charges,
                       historical_churn, risk_score
                FROM heldout_predictions
                """
            ).fetchall()
        rows = [dict(row) for row in raw]
        selected, summary = rank_rows(rows, contract, budget)
        customers = [
            {
                "customerID": row["customer_id"],
                "contract": row["contract"],
                "tenure": int(row["tenure"]),
                "monthlyCharges": float(row["monthly_charges"]),
                "riskScore": float(row["risk_score"]),
            }
            for row in selected
        ]
        return {
            "contract": contract,
            "budget": budget,
            "returned_count": len(customers),
            "customers": customers,
            **summary,
        }

    @app.get("/api/customers/{customer_id}")
    def customer(customer_id: str) -> dict:
        if not database_ready(database_path):
            raise HTTPException(status_code=503, detail="Held-out customer database is unavailable")
        with sqlite3.connect(database_path) as connection:
            connection.row_factory = sqlite3.Row
            row = connection.execute(
                """
                SELECT customer_id, contract, tenure, monthly_charges,
                       historical_churn, risk_score
                FROM heldout_predictions WHERE customer_id = ?
                """,
                (customer_id,),
            ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Customer not found in held-out set")
        result = dict(row)
        return {
            "customerID": result["customer_id"],
            "contract": result["contract"],
            "tenure": int(result["tenure"]),
            "monthlyCharges": float(result["monthly_charges"]),
            "riskScore": float(result["risk_score"]),
            "historicalChurn": bool(result["historical_churn"]),
        }

    @app.post("/api/predict")
    def predict(request: PredictionRequest) -> dict:
        require_model()
        frame = pd.DataFrame([request.model_dump()])
        features = app.state.feature_schema["features"]
        try:
            probability = float(app.state.model.predict_proba(frame[features])[:, 1][0])
        except Exception as exc:
            raise HTTPException(status_code=422, detail=f"Prediction request could not be scored: {exc}") from exc
        probability = min(1.0, max(0.0, probability))
        return {"riskScore": probability, "modelVersion": app.state.metrics["model_version"]}

    @app.get("/api/model/metrics")
    def metrics() -> dict:
        require_model()
        return dict(app.state.metrics)

    return app


app = create_app()
