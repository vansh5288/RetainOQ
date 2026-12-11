from __future__ import annotations

import json
import os
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, Query, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from backend.api.schemas import (
    BatchPredictionRequest,
    PredictionRequest,
    ReportExportRequest,
)
from backend.preprocessing.telco import (
    DEFAULT_ARTIFACT_DIR,
    DEFAULT_CSV,
    DEFAULT_DATABASE,
    FEATURES,
)
from backend.services.explainer import explain_single_row
from backend.services.profiler import (
    inspect_excel_sheets,
    parse_excel_sheet,
    validate_and_score_telecom_batch,
)
from backend.services.reports import (
    build_excel_report,
    build_pdf_report,
    build_predictions_csv,
)
from backend.services.sql_analytics import execute_sql_query, list_sql_queries


DEFAULT_ORIGINS = (
    "http://localhost:3000,http://127.0.0.1:3000,"
    "http://localhost:5173,http://127.0.0.1:5173"
)


def environment_paths() -> tuple[Path, Path, Path]:
    artifact_dir = Path(os.getenv("CHURN_ARTIFACT_DIR", DEFAULT_ARTIFACT_DIR))
    database_path = Path(os.getenv("CHURN_DATABASE_PATH", DEFAULT_DATABASE))
    csv_path = Path(os.getenv("CHURN_CSV_PATH", DEFAULT_CSV))
    return artifact_dir, database_path, csv_path


def table_exists(database_path: Path, table_name: str) -> bool:
    if not database_path.exists():
        return False
    try:
        with sqlite3.connect(database_path) as connection:
            row = connection.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                (table_name,),
            ).fetchone()
            return row is not None
    except sqlite3.Error:
        return False


def database_ready(database_path: Path) -> bool:
    return table_exists(database_path, "heldout_predictions")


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


def _row_to_feature_dict(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "gender": row["gender"],
        "SeniorCitizen": int(row["senior_citizen"]),
        "Partner": row["partner"],
        "Dependents": row["dependents"],
        "tenure": float(row["tenure"]),
        "PhoneService": row["phone_service"],
        "MultipleLines": row["multiple_lines"],
        "InternetService": row["internet_service"],
        "OnlineSecurity": row["online_security"],
        "OnlineBackup": row["online_backup"],
        "DeviceProtection": row["device_protection"],
        "TechSupport": row["tech_support"],
        "StreamingTV": row["streaming_tv"],
        "StreamingMovies": row["streaming_movies"],
        "Contract": row["contract"],
        "PaperlessBilling": row["paperless_billing"],
        "PaymentMethod": row["payment_method"],
        "MonthlyCharges": float(row["monthly_charges"]),
        "TotalCharges": float(row["total_charges"]) if row["total_charges"] is not None else float("nan"),
    }


def create_app() -> FastAPI:
    artifact_dir, database_path, csv_path = environment_paths()
    origins = [
        origin.strip()
        for origin in os.getenv("FRONTEND_ORIGINS", DEFAULT_ORIGINS).split(",")
        if origin.strip()
    ]

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        try:
            model_path = artifact_dir / "model.joblib"
            metrics_path = artifact_dir / "metrics.json"
            schema_path = artifact_dir / "feature_schema.json"
            shap_summary_path = artifact_dir / "shap_summary.json"
            shap_bg_path = artifact_dir / "shap_background.joblib"

            if not model_path.exists():
                app.state.load_error = f"Missing model artifact: {model_path}"
                yield
                return
            if not metrics_path.exists() or not schema_path.exists():
                app.state.load_error = "Missing metrics or feature schema artifact"
                yield
                return

            app.state.model = joblib.load(model_path)
            app.state.metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
            app.state.feature_schema = json.loads(schema_path.read_text(encoding="utf-8"))
            if shap_summary_path.exists():
                app.state.shap_summary = json.loads(shap_summary_path.read_text(encoding="utf-8"))
            if shap_bg_path.exists():
                app.state.shap_background = joblib.load(shap_bg_path)
            app.state.model_ready = True
            app.state.load_error = None
        except Exception as exc:
            app.state.load_error = f"Could not load model artifacts: {exc}"
            app.state.model_ready = False
        yield

    app = FastAPI(
        title="RetainIQ Churn & Analytics API",
        version="2.0.0",
        description="Customer churn prediction, SHAP explainability, universal dataset profiling, SQL analytics, and report generation API.",
        lifespan=lifespan,
    )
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
    app.state.shap_summary = None
    app.state.shap_background = None
    app.state.model_ready = False
    app.state.load_error = None

    def require_model() -> None:
        if not app.state.model_ready:
            raise HTTPException(
                status_code=503,
                detail=app.state.load_error or "Model artifacts are unavailable",
            )

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        db_ready = database_ready(database_path)
        api_ready = True
        return {
            "api_ready": api_ready,
            "model_ready": app.state.model_ready,
            "database_ready": db_ready,
            "shap_ready": app.state.shap_summary is not None and app.state.shap_background is not None,
            "ready": api_ready and app.state.model_ready and db_ready,
            "model_version": app.state.metrics.get("model_version") if app.state.metrics else None,
            "detail": app.state.load_error,
        }

    @app.get("/api/overview")
    def overview() -> dict[str, Any]:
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
            by_contract.append(
                {
                    "contract": contract,
                    "customer_count": count,
                    "historical_churn_count": left,
                    "historical_churn_rate": float(left / count) if count else 0.0,
                }
            )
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
    ) -> dict[str, Any]:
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

    @app.get("/api/customers")
    def list_customers(
        search: str = Query("", max_length=80),
        contract: str = Query("all"),
        internet_service: str = Query("all"),
        scope: str = Query("heldout"),
        limit: int = Query(50, ge=1, le=500),
        offset: int = Query(0, ge=0),
    ) -> dict[str, Any]:
        if not database_ready(database_path):
            raise HTTPException(status_code=503, detail="Customer database is unavailable")

        has_full = table_exists(database_path, "customers")
        with sqlite3.connect(database_path) as connection:
            connection.row_factory = sqlite3.Row
            if has_full:
                where_clauses: list[str] = []
                params: list[Any] = []
                if scope == "heldout":
                    where_clauses.append("hp.customer_id IS NOT NULL")
                if contract != "all":
                    where_clauses.append("c.contract = ?")
                    params.append(contract)
                if internet_service != "all":
                    where_clauses.append("c.internet_service = ?")
                    params.append(internet_service)
                if search.strip():
                    q = f"%{search.strip()}%"
                    where_clauses.append("(c.customer_id LIKE ? OR c.payment_method LIKE ? OR c.contract LIKE ?)")
                    params.extend([q, q, q])

                where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
                total = connection.execute(
                    f"""
                    SELECT COUNT(*) FROM customers c
                    LEFT JOIN heldout_predictions hp ON c.customer_id = hp.customer_id
                    {where_sql}
                    """,
                    params,
                ).fetchone()[0]
                raw_rows = connection.execute(
                    f"""
                    SELECT c.*, hp.risk_score AS heldout_risk_score
                    FROM customers c
                    LEFT JOIN heldout_predictions hp ON c.customer_id = hp.customer_id
                    {where_sql}
                    ORDER BY COALESCE(hp.risk_score, -1) DESC, c.customer_id ASC
                    LIMIT ? OFFSET ?
                    """,
                    [*params, limit, offset],
                ).fetchall()
                items = [
                    {
                        "customerID": r["customer_id"],
                        "gender": r["gender"],
                        "seniorCitizen": int(r["senior_citizen"]),
                        "partner": r["partner"],
                        "dependents": r["dependents"],
                        "contract": r["contract"],
                        "tenure": int(r["tenure"]),
                        "internetService": r["internet_service"],
                        "onlineSecurity": r["online_security"],
                        "techSupport": r["tech_support"],
                        "paymentMethod": r["payment_method"],
                        "paperlessBilling": r["paperless_billing"],
                        "monthlyCharges": float(r["monthly_charges"]),
                        "totalCharges": float(r["total_charges"]) if r["total_charges"] is not None else None,
                        "historicalChurn": bool(r["churn_flag"]),
                        "inHeldoutSet": r["heldout_risk_score"] is not None,
                        "riskScore": float(r["heldout_risk_score"]) if r["heldout_risk_score"] is not None else None,
                    }
                    for r in raw_rows
                ]
            else:
                where_clauses = []
                params = []
                if contract != "all":
                    where_clauses.append("contract = ?")
                    params.append(contract)
                if search.strip():
                    where_clauses.append("customer_id LIKE ?")
                    params.append(f"%{search.strip()}%")
                where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
                total = connection.execute(
                    f"SELECT COUNT(*) FROM heldout_predictions {where_sql}", params
                ).fetchone()[0]
                raw_rows = connection.execute(
                    f"""
                    SELECT customer_id, contract, tenure, monthly_charges, historical_churn, risk_score
                    FROM heldout_predictions
                    {where_sql}
                    ORDER BY risk_score DESC, customer_id ASC
                    LIMIT ? OFFSET ?
                    """,
                    [*params, limit, offset],
                ).fetchall()
                items = [
                    {
                        "customerID": r["customer_id"],
                        "contract": r["contract"],
                        "tenure": int(r["tenure"]),
                        "monthlyCharges": float(r["monthly_charges"]),
                        "historicalChurn": bool(r["historical_churn"]),
                        "inHeldoutSet": True,
                        "riskScore": float(r["risk_score"]),
                    }
                    for r in raw_rows
                ]

        return {"total": int(total), "limit": limit, "offset": offset, "customers": items}

    @app.get("/api/customers/{customer_id}")
    def customer(customer_id: str) -> dict[str, Any]:
        if not database_ready(database_path):
            raise HTTPException(status_code=503, detail="Held-out customer database is unavailable")
        has_full = table_exists(database_path, "customers")
        with sqlite3.connect(database_path) as connection:
            connection.row_factory = sqlite3.Row
            hp_row = connection.execute(
                """
                SELECT customer_id, contract, tenure, monthly_charges,
                       historical_churn, risk_score
                FROM heldout_predictions WHERE customer_id = ?
                """,
                (customer_id,),
            ).fetchone()
            full_row = (
                connection.execute(
                    "SELECT * FROM customers WHERE customer_id = ?", (customer_id,)
                ).fetchone()
                if has_full
                else None
            )

        if hp_row is None and full_row is None:
            raise HTTPException(status_code=404, detail="Customer not found in held-out set")

        if hp_row is not None:
            result: dict[str, Any] = {
                "customerID": hp_row["customer_id"],
                "contract": hp_row["contract"],
                "tenure": int(hp_row["tenure"]),
                "monthlyCharges": float(hp_row["monthly_charges"]),
                "riskScore": float(hp_row["risk_score"]),
                "historicalChurn": bool(hp_row["historical_churn"]),
                "inHeldoutSet": True,
            }
        else:
            assert full_row is not None
            result = {
                "customerID": full_row["customer_id"],
                "contract": full_row["contract"],
                "tenure": int(full_row["tenure"]),
                "monthlyCharges": float(full_row["monthly_charges"]),
                "riskScore": None,
                "historicalChurn": bool(full_row["churn_flag"]),
                "inHeldoutSet": False,
            }

        if full_row is not None:
            result["attributes"] = _row_to_feature_dict(dict(full_row))
        return result

    @app.get("/api/explain/global")
    @app.get("/api/model/shap")
    def explain_global() -> dict[str, Any]:
        require_model()
        if app.state.shap_summary is None:
            raise HTTPException(status_code=503, detail="SHAP summary artifact is unavailable; run training first.")
        return dict(app.state.shap_summary)

    @app.get("/api/explain/{customer_id}")
    def explain_customer(customer_id: str) -> dict[str, Any]:
        require_model()
        if app.state.shap_background is None:
            raise HTTPException(status_code=503, detail="SHAP background artifact is unavailable.")
        if not table_exists(database_path, "customers"):
            raise HTTPException(status_code=503, detail="Full customer attributes table is unavailable.")

        with sqlite3.connect(database_path) as connection:
            connection.row_factory = sqlite3.Row
            full_row = connection.execute(
                "SELECT * FROM customers WHERE customer_id = ?", (customer_id,)
            ).fetchone()
            hp_row = (
                connection.execute(
                    "SELECT risk_score, historical_churn FROM heldout_predictions WHERE customer_id = ?",
                    (customer_id,),
                ).fetchone()
                if database_ready(database_path)
                else None
            )

        if full_row is None:
            raise HTTPException(status_code=404, detail="Customer not found")

        features = app.state.feature_schema["features"]
        attr_dict = _row_to_feature_dict(dict(full_row))
        row_df = pd.DataFrame([attr_dict])[features]
        prob = float(app.state.model.predict_proba(row_df)[:, 1][0])
        prob = min(1.0, max(0.0, prob))
        explanation = explain_single_row(app.state.model, row_df, app.state.shap_background)

        return {
            "customerID": customer_id,
            "modelVersion": app.state.metrics["model_version"],
            "modelName": app.state.metrics["winner"],
            "riskScore": round(float(hp_row["risk_score"]) if hp_row is not None else prob, 6),
            "historicalChurn": bool(full_row["churn_flag"]),
            "inHeldoutSet": hp_row is not None,
            "attributes": attr_dict,
            **explanation,
        }

    @app.post("/api/predict")
    def predict(request: PredictionRequest) -> dict[str, Any]:
        require_model()
        frame = pd.DataFrame([request.model_dump()])
        features = app.state.feature_schema["features"]
        try:
            probability = float(app.state.model.predict_proba(frame[features])[:, 1][0])
        except Exception as exc:
            raise HTTPException(status_code=422, detail=f"Prediction request could not be scored: {exc}") from exc
        probability = min(1.0, max(0.0, probability))
        tier = "High" if probability >= 0.70 else ("Medium" if probability >= 0.40 else "Low")

        response: dict[str, Any] = {
            "riskScore": probability,
            "riskTier": tier,
            "modelVersion": app.state.metrics["model_version"],
        }
        if app.state.shap_background is not None:
            try:
                response["explanation"] = explain_single_row(
                    app.state.model, frame[features], app.state.shap_background
                )
            except Exception:
                pass
        return response

    @app.post("/api/predict/batch")
    def predict_batch(request: BatchPredictionRequest) -> dict[str, Any]:
        require_model()
        features = app.state.feature_schema.get("features", FEATURES)
        result = validate_and_score_telecom_batch(
            rows=request.rows,
            column_mapping=request.column_mapping,
            model=app.state.model,
            required_features=features,
            id_column=request.id_column,
        )
        return {
            "modelVersion": app.state.metrics["model_version"],
            "modelName": app.state.metrics["winner"],
            **result,
        }

    @app.get("/api/model/metrics")
    def metrics() -> dict[str, Any]:
        require_model()
        return dict(app.state.metrics)

    @app.post("/api/datasets/excel-sheets")
    async def excel_sheets(file: UploadFile = File(...)) -> dict[str, Any]:
        content = await file.read()
        try:
            sheets = inspect_excel_sheets(content)
            return {"filename": file.filename, "sheet_names": sheets}
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Unable to read Excel workbook: {exc}") from exc

    @app.post("/api/datasets/parse-excel")
    async def parse_excel(
        file: UploadFile = File(...),
        sheet_name: str | None = Form(default=None),
    ) -> dict[str, Any]:
        content = await file.read()
        try:
            parsed = parse_excel_sheet(content, sheet_name=sheet_name)
            return {"filename": file.filename, **parsed}
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Unable to parse Excel sheet: {exc}") from exc

    @app.get("/api/sql/queries")
    def get_sql_queries() -> dict[str, Any]:
        return {"queries": list_sql_queries()}

    @app.get("/api/sql/run/{query_id}")
    def run_sql_query(query_id: str) -> dict[str, Any]:
        if not database_ready(database_path) or not table_exists(database_path, "customers"):
            raise HTTPException(
                status_code=503,
                detail="SQLite database tables (customers, heldout_predictions) are unavailable. Run training first.",
            )
        try:
            return execute_sql_query(database_path, query_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except sqlite3.Error as exc:
            raise HTTPException(status_code=500, detail=f"SQL execution failed: {exc}") from exc

    @app.post("/api/reports/csv")
    def export_csv(payload: ReportExportRequest) -> Response:
        data = build_predictions_csv(payload.predictions)
        return Response(
            content=data,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="retainiq_predictions.csv"'},
        )

    @app.post("/api/reports/excel")
    def export_excel(payload: ReportExportRequest) -> Response:
        data = build_excel_report(payload.model_dump())
        return Response(
            content=data,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="retainiq_analysis_summary.xlsx"'},
        )

    @app.post("/api/reports/pdf")
    def export_pdf(payload: ReportExportRequest) -> Response:
        data = build_pdf_report(payload.model_dump())
        return Response(
            content=data,
            media_type="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="retainiq_analysis_report.pdf"'},
        )

    return app


app = create_app()
