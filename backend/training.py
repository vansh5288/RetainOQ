from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.metrics import average_precision_score


PROJECT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CSV = PROJECT_DIR / "data" / "telco_churn.csv"
DEFAULT_ARTIFACT_DIR = PROJECT_DIR / "artifacts"
DEFAULT_DATABASE = PROJECT_DIR / "data" / "churn.db"
MODEL_VERSION = "churn-model-v1"

NUMERIC_FEATURES = ["SeniorCitizen", "tenure", "MonthlyCharges", "TotalCharges"]
CATEGORICAL_FEATURES = [
    "gender", "Partner", "Dependents", "PhoneService", "MultipleLines",
    "InternetService", "OnlineSecurity", "OnlineBackup", "DeviceProtection",
    "TechSupport", "StreamingTV", "StreamingMovies", "Contract",
    "PaperlessBilling", "PaymentMethod",
]
FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES
REQUIRED_COLUMNS = {"customerID", "Churn", *FEATURES}
EXCLUDED_COLUMNS = {"customerID", "Churn", "Churn Reason", "ChurnReason", "Unnamed: 21", "Unnamed: 22"}


def validate_data(df: pd.DataFrame) -> pd.DataFrame:
    missing = sorted(REQUIRED_COLUMNS.difference(df.columns))
    if missing:
        raise ValueError(f"CSV is missing required columns: {', '.join(missing)}")
    if df["customerID"].isna().any():
        raise ValueError("CSV contains missing customerID values")
    if df["customerID"].duplicated().any():
        duplicates = int(df["customerID"].duplicated().sum())
        raise ValueError(f"CSV contains {duplicates} duplicate customer IDs")
    invalid = sorted(set(df["Churn"].dropna().astype(str).unique()).difference({"Yes", "No"}))
    if invalid:
        raise ValueError(f"CSV contains invalid Churn labels: {', '.join(invalid)}")
    if df["Churn"].isna().any():
        raise ValueError("CSV contains missing Churn labels")

    df = df.copy()
    df["TotalCharges"] = pd.to_numeric(df["TotalCharges"], errors="coerce")
    df["MonthlyCharges"] = pd.to_numeric(df["MonthlyCharges"], errors="coerce")
    df["tenure"] = pd.to_numeric(df["tenure"], errors="coerce")
    df["SeniorCitizen"] = pd.to_numeric(df["SeniorCitizen"], errors="coerce")
    numeric = NUMERIC_FEATURES
    if df[numeric].isna().all().any():
        raise ValueError("A required numeric feature is entirely missing")
    return df


def make_preprocessor(numeric_features: list[str], categorical_features: list[str]) -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("numeric", Pipeline([
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
            ]), numeric_features),
            ("categorical", Pipeline([
                ("imputer", SimpleImputer(strategy="most_frequent")),
                ("one_hot", OneHotEncoder(handle_unknown="ignore")),
            ]), categorical_features),
        ]
    )


def train(csv_path: Path = DEFAULT_CSV, artifact_dir: Path = DEFAULT_ARTIFACT_DIR, database_path: Path = DEFAULT_DATABASE) -> dict[str, Any]:
    if not csv_path.exists():
        raise FileNotFoundError(f"Real CSV not found: {csv_path}")

    df = validate_data(pd.read_csv(csv_path))
    y = df["Churn"].map({"Yes": 1, "No": 0}).astype(int)
    X = df[FEATURES].copy()

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )

    baseline_preprocessor = make_preprocessor(["tenure"], ["Contract"])
    baseline = Pipeline([
        ("preprocessor", baseline_preprocessor),
        ("classifier", LogisticRegression(random_state=42, max_iter=1000)),
    ])

    broad_preprocessor = make_preprocessor(NUMERIC_FEATURES, CATEGORICAL_FEATURES)
    logistic = Pipeline([
        ("preprocessor", broad_preprocessor),
        ("classifier", LogisticRegression(random_state=42, max_iter=1000)),
    ])
    forest = Pipeline([
        ("preprocessor", make_preprocessor(NUMERIC_FEATURES, CATEGORICAL_FEATURES)),
        ("classifier", RandomForestClassifier(
            n_estimators=300, random_state=42, n_jobs=-1, class_weight="balanced"
        )),
    ])

    candidates = [
        ("contract_tenure_logistic_baseline", baseline, ["Contract", "tenure"]),
        ("broad_logistic_regression", logistic, FEATURES),
        ("broad_random_forest", forest, FEATURES),
    ]
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_results: dict[str, float] = {}
    for name, pipeline, features in candidates:
        fit_X = df.loc[X_train.index, features]
        scores = cross_val_score(pipeline, fit_X, y_train, cv=cv, scoring="average_precision")
        cv_results[name] = float(scores.mean())

    winner_name = max(cv_results, key=lambda name: (cv_results[name], -list(cv_results).index(name)))
    winner = next(pipeline for name, pipeline, _ in candidates if name == winner_name)
    winner_features = next(features for name, _, features in candidates if name == winner_name)
    winner.fit(df.loc[X_train.index, winner_features], y_train)

    test_features = df.loc[X_test.index, winner_features]
    risk_scores = winner.predict_proba(test_features)[:, 1]
    ranked = pd.DataFrame({
        "customerID": df.loc[X_test.index, "customerID"].astype(str),
        "contract": df.loc[X_test.index, "Contract"].astype(str),
        "tenure": df.loc[X_test.index, "tenure"].astype(float),
        "monthlyCharges": df.loc[X_test.index, "MonthlyCharges"].astype(float),
        "historicalChurn": y_test.astype(int),
        "riskScore": risk_scores,
    }).sort_values(["riskScore", "customerID"], ascending=[False, True], kind="mergesort")

    top_100 = ranked.head(100)
    overall_churn_rate = float(y_test.mean())
    top_precision = float(top_100["historicalChurn"].mean()) if len(top_100) else 0.0
    lift = float(top_precision / overall_churn_rate) if overall_churn_rate else 0.0
    test_average_precision = float(average_precision_score(y_test, risk_scores))

    artifact_dir.mkdir(parents=True, exist_ok=True)
    database_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(winner, artifact_dir / "model.joblib")

    feature_schema = {
        "model_version": MODEL_VERSION,
        "features": winner_features,
        "numeric_features": NUMERIC_FEATURES if winner_name != "contract_tenure_logistic_baseline" else ["tenure"],
        "categorical_features": CATEGORICAL_FEATURES if winner_name != "contract_tenure_logistic_baseline" else ["Contract"],
        "excluded_features": sorted(EXCLUDED_COLUMNS),
        "target": "Churn (Yes=1, No=0)",
        "split": {"test_size": 0.20, "random_state": 42, "stratified": True},
    }
    (artifact_dir / "feature_schema.json").write_text(json.dumps(feature_schema, indent=2), encoding="utf-8")

    metrics = {
        "model_version": MODEL_VERSION,
        "winner": winner_name,
        "cross_validation_average_precision": cv_results,
        "test_average_precision": test_average_precision,
        "test_size": int(len(X_test)),
        "overall_churn_rate": overall_churn_rate,
        "precision_at_100": top_precision,
        "lift_at_100": lift,
        "top_100_count": int(len(top_100)),
        "features_used": winner_features,
        "dataset": "full data/telco_churn.csv",
    }
    (artifact_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    save_heldout_predictions(database_path, ranked)
    return metrics


def save_heldout_predictions(database_path: Path, ranked: pd.DataFrame) -> None:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(database_path) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS heldout_predictions (
                customer_id TEXT PRIMARY KEY,
                contract TEXT NOT NULL,
                tenure REAL NOT NULL,
                monthly_charges REAL NOT NULL,
                historical_churn INTEGER NOT NULL CHECK(historical_churn IN (0, 1)),
                risk_score REAL NOT NULL
            )
            """
        )
        connection.execute("DELETE FROM heldout_predictions")
        rows = [
            (
                str(row.customerID), str(row.contract), float(row.tenure),
                float(row.monthlyCharges), int(row.historicalChurn), float(row.riskScore),
            )
            for row in ranked.itertuples(index=False)
        ]
        connection.executemany(
            """
            INSERT INTO heldout_predictions
            (customer_id, contract, tenure, monthly_charges, historical_churn, risk_score)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            rows,
        )


if __name__ == "__main__":
    result = train()
    print(json.dumps(result, indent=2))
