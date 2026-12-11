from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


PROJECT_DIR = Path(__file__).resolve().parent.parent.parent
DEFAULT_CSV = PROJECT_DIR / "data" / "telco_churn.csv"
DEFAULT_ARTIFACT_DIR = PROJECT_DIR / "artifacts"
DEFAULT_DATABASE = PROJECT_DIR / "data" / "churn.db"

NUMERIC_FEATURES = ["SeniorCitizen", "tenure", "MonthlyCharges", "TotalCharges"]
CATEGORICAL_FEATURES = [
    "gender",
    "Partner",
    "Dependents",
    "PhoneService",
    "MultipleLines",
    "InternetService",
    "OnlineSecurity",
    "OnlineBackup",
    "DeviceProtection",
    "TechSupport",
    "StreamingTV",
    "StreamingMovies",
    "Contract",
    "PaperlessBilling",
    "PaymentMethod",
]
FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES
REQUIRED_COLUMNS = {"customerID", "Churn", *FEATURES}
EXCLUDED_COLUMNS = {
    "customerID",
    "Churn",
    "Churn Reason",
    "ChurnReason",
    "Unnamed: 21",
    "Unnamed: 22",
}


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

    cleaned = df.copy()
    cleaned["customerID"] = cleaned["customerID"].astype(str).str.strip()
    for col in NUMERIC_FEATURES:
        cleaned[col] = pd.to_numeric(cleaned[col], errors="coerce")
    if cleaned[NUMERIC_FEATURES].isna().all().any():
        raise ValueError("A required numeric feature is entirely missing")
    for col in CATEGORICAL_FEATURES:
        cleaned[col] = cleaned[col].astype(str).str.strip()
    return cleaned


def make_preprocessor(
    numeric_features: list[str],
    categorical_features: list[str],
    scale_numeric: bool = True,
) -> ColumnTransformer:
    numeric_steps: list[tuple[str, Any]] = [("imputer", SimpleImputer(strategy="median"))]
    if scale_numeric:
        numeric_steps.append(("scaler", StandardScaler()))

    transformers: list[tuple[str, Any, list[str]]] = []
    if numeric_features:
        transformers.append(("numeric", Pipeline(numeric_steps), numeric_features))
    if categorical_features:
        transformers.append(
            (
                "categorical",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("one_hot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
                    ]
                ),
                categorical_features,
            )
        )
    return ColumnTransformer(transformers=transformers, remainder="drop")
