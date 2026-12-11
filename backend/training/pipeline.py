from __future__ import annotations

import json
import sqlite3
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline

from backend.preprocessing.telco import (
    CATEGORICAL_FEATURES,
    DEFAULT_ARTIFACT_DIR,
    DEFAULT_CSV,
    DEFAULT_DATABASE,
    EXCLUDED_COLUMNS,
    FEATURES,
    NUMERIC_FEATURES,
    make_preprocessor,
    validate_data,
)
from backend.services.explainer import compute_global_shap_summary

try:
    from xgboost import XGBClassifier
    HAS_XGBOOST = True
except Exception:
    XGBClassifier = None
    HAS_XGBOOST = False

try:
    from lightgbm import LGBMClassifier
    HAS_LIGHTGBM = True
except Exception:
    LGBMClassifier = None
    HAS_LIGHTGBM = False


V1_BENCHMARK: dict[str, Any] = {
    "model_version": "churn-model-v1",
    "winner": "broad_logistic_regression",
    "cross_validation_average_precision": {
        "contract_tenure_logistic_baseline": 0.5158102794180314,
        "broad_logistic_regression": 0.6614299044509414,
        "broad_random_forest": 0.6099956616633034,
    },
    "test_average_precision": 0.6334285921532531,
    "test_size": 1409,
    "overall_churn_rate": 0.2654364797728886,
    "precision_at_100": 0.73,
    "lift_at_100": 2.750187165775401,
    "top_100_count": 100,
    "features_used": FEATURES,
    "dataset": "full data/telco_churn.csv",
}


def compute_ece(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> tuple[float, list[dict[str, Any]]]:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n_total = len(y_true)
    curve: list[dict[str, Any]] = []
    for i in range(n_bins):
        low, high = bins[i], bins[i + 1]
        if i == n_bins - 1:
            mask = (y_prob >= low) & (y_prob <= high)
        else:
            mask = (y_prob >= low) & (y_prob < high)
        count = int(mask.sum())
        if count > 0:
            mean_pred = float(y_prob[mask].mean())
            frac_pos = float(y_true[mask].mean())
            ece += (count / n_total) * abs(frac_pos - mean_pred)
            curve.append(
                {
                    "bin_label": f"{int(low * 100)}-{int(high * 100)}%",
                    "mean_predicted": round(mean_pred, 4),
                    "fraction_positive": round(frac_pos, 4),
                    "count": count,
                }
            )
    return float(ece), curve


def _sample_curve(x_vals: np.ndarray, y_vals: np.ndarray, x_key: str, y_key: str, max_points: int = 35) -> list[dict[str, float]]:
    if len(x_vals) <= max_points:
        indices = np.arange(len(x_vals))
    else:
        indices = np.unique(np.linspace(0, len(x_vals) - 1, max_points, dtype=int))
    return [
        {x_key: round(float(x_vals[i]), 4), y_key: round(float(y_vals[i]), 4)}
        for i in indices
    ]


def compute_classification_metrics(
    y_true: pd.Series | np.ndarray,
    y_prob: np.ndarray,
    threshold: float = 0.5,
) -> dict[str, Any]:
    y_arr = np.asarray(y_true, dtype=int)
    prob_arr = np.clip(np.asarray(y_prob, dtype=float), 0.0, 1.0)
    y_pred = (prob_arr >= threshold).astype(int)

    tn, fp, fn, tp = confusion_matrix(y_arr, y_pred, labels=[0, 1]).ravel()
    order = np.argsort(-prob_arr, kind="mergesort")
    sorted_y = y_arr[order]
    base_rate = float(y_arr.mean()) if len(y_arr) else 0.0

    p50 = float(sorted_y[:50].mean()) if len(sorted_y) >= 1 else 0.0
    p100 = float(sorted_y[:100].mean()) if len(sorted_y) >= 1 else 0.0
    lift100 = float(p100 / base_rate) if base_rate > 0 else 0.0

    ece, cal_curve = compute_ece(y_arr, prob_arr, n_bins=10)
    fpr, tpr, _ = roc_curve(y_arr, prob_arr)
    prec_curve, rec_curve, _ = precision_recall_curve(y_arr, prob_arr)

    return {
        "sample_count": int(len(y_arr)),
        "churn_rate": round(base_rate, 6),
        "accuracy": round(float(accuracy_score(y_arr, y_pred)), 4),
        "precision": round(float(precision_score(y_arr, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_arr, y_pred, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_arr, y_pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_arr, prob_arr)), 4),
        "average_precision": round(float(average_precision_score(y_arr, prob_arr)), 6),
        "precision_at_50": round(p50, 4),
        "precision_at_100": round(p100, 4),
        "lift_at_100": round(lift100, 4),
        "calibration_error": round(ece, 4),
        "brier_score": round(float(brier_score_loss(y_arr, prob_arr)), 4),
        "confusion_matrix": {
            "tp": int(tp),
            "fp": int(fp),
            "fn": int(fn),
            "tn": int(tn),
        },
        "roc_curve": _sample_curve(fpr, tpr, "fpr", "tpr"),
        "pr_curve": _sample_curve(rec_curve[::-1], prec_curve[::-1], "recall", "precision"),
        "calibration_curve": cal_curve,
    }


def _build_candidates(scale_pos_weight: float) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = [
        {
            "name": "contract_tenure_logistic_baseline",
            "label": "Contract & Tenure Logistic Baseline",
            "features": ["Contract", "tenure"],
            "pipeline": Pipeline(
                [
                    ("preprocessor", make_preprocessor(["tenure"], ["Contract"], scale_numeric=True)),
                    ("classifier", LogisticRegression(random_state=42, max_iter=1000)),
                ]
            ),
            "param_grid": None,
        },
        {
            "name": "broad_logistic_regression",
            "label": "Full-Feature Logistic Regression",
            "features": FEATURES,
            "pipeline": Pipeline(
                [
                    ("preprocessor", make_preprocessor(NUMERIC_FEATURES, CATEGORICAL_FEATURES, scale_numeric=True)),
                    ("classifier", LogisticRegression(random_state=42, max_iter=1000)),
                ]
            ),
            "param_grid": {
                "classifier__C": [0.1, 0.5, 1.0, 2.0],
            },
        },
        {
            "name": "broad_random_forest",
            "label": "Random Forest Classifier",
            "features": FEATURES,
            "pipeline": Pipeline(
                [
                    ("preprocessor", make_preprocessor(NUMERIC_FEATURES, CATEGORICAL_FEATURES, scale_numeric=False)),
                    ("classifier", RandomForestClassifier(random_state=42, n_jobs=1, class_weight="balanced")),
                ]
            ),
            "param_grid": {
                "classifier__n_estimators": [200],
                "classifier__max_depth": [8, 12],
                "classifier__min_samples_leaf": [4, 10],
            },
        },
    ]

    if HAS_XGBOOST and XGBClassifier is not None:
        candidates.append(
            {
                "name": "xgboost_classifier",
                "label": "XGBoost Classifier",
                "features": FEATURES,
                "pipeline": Pipeline(
                    [
                        ("preprocessor", make_preprocessor(NUMERIC_FEATURES, CATEGORICAL_FEATURES, scale_numeric=False)),
                        (
                            "classifier",
                            XGBClassifier(
                                random_state=42,
                                eval_metric="logloss",
                                n_jobs=1,
                                tree_method="hist",
                                subsample=0.85,
                                colsample_bytree=0.85,
                            ),
                        ),
                    ]
                ),
                "param_grid": {
                    "classifier__n_estimators": [120, 200],
                    "classifier__max_depth": [3, 4],
                    "classifier__learning_rate": [0.04],
                    "classifier__scale_pos_weight": [1.0, round(scale_pos_weight, 2)],
                },
            }
        )

    if HAS_LIGHTGBM and LGBMClassifier is not None:
        candidates.append(
            {
                "name": "lightgbm_classifier",
                "label": "LightGBM Classifier",
                "features": FEATURES,
                "pipeline": Pipeline(
                    [
                        ("preprocessor", make_preprocessor(NUMERIC_FEATURES, CATEGORICAL_FEATURES, scale_numeric=False)),
                        (
                            "classifier",
                            LGBMClassifier(
                                random_state=42,
                                n_jobs=1,
                                verbose=-1,
                                subsample=0.85,
                                colsample_bytree=0.85,
                            ),
                        ),
                    ]
                ),
                "param_grid": {
                    "classifier__n_estimators": [120, 200],
                    "classifier__num_leaves": [15, 31],
                    "classifier__learning_rate": [0.04],
                    "classifier__min_child_samples": [30],
                },
            }
        )

    return candidates


def _evaluate_candidate_nested_cv(
    candidate: dict[str, Any],
    X_train_full: pd.DataFrame,
    y_train_full: pd.Series,
    outer_cv: StratifiedKFold,
) -> dict[str, Any]:
    features: list[str] = candidate["features"]
    X_sub = X_train_full[features]
    oof_probs = np.zeros(len(X_sub), dtype=float)
    fold_aps: list[float] = []

    inner_cv = StratifiedKFold(n_splits=3, shuffle=True, random_state=42)
    param_grid = candidate["param_grid"]

    for train_idx, val_idx in outer_cv.split(X_sub, y_train_full):
        X_f_train = X_sub.iloc[train_idx]
        y_f_train = y_train_full.iloc[train_idx]
        X_f_val = X_sub.iloc[val_idx]
        y_f_val = y_train_full.iloc[val_idx]

        est = clone(candidate["pipeline"])
        if param_grid:
            search = GridSearchCV(
                est,
                param_grid=param_grid,
                cv=inner_cv,
                scoring="average_precision",
                n_jobs=1,
            )
            search.fit(X_f_train, y_f_train)
            fold_model = search.best_estimator_
        else:
            est.fit(X_f_train, y_f_train)
            fold_model = est

        val_probs = fold_model.predict_proba(X_f_val)[:, 1]
        oof_probs[val_idx] = val_probs
        fold_aps.append(float(average_precision_score(y_f_val, val_probs)))

    # Fit final hyperparameter search on training data ONLY (never touching test split)
    final_est = clone(candidate["pipeline"])
    best_params: dict[str, Any] = {}
    if param_grid:
        final_search = GridSearchCV(
            final_est,
            param_grid=param_grid,
            cv=outer_cv,
            scoring="average_precision",
            n_jobs=1,
        )
        final_search.fit(X_sub, y_train_full)
        fitted_model = final_search.best_estimator_
        best_params = {
            k.replace("classifier__", ""): v for k, v in final_search.best_params_.items()
        }
    else:
        final_est.fit(X_sub, y_train_full)
        fitted_model = final_est

    oof_metrics = compute_classification_metrics(y_train_full, oof_probs)
    return {
        "model": fitted_model,
        "best_params": best_params,
        "cv_ap_mean": float(np.mean(fold_aps)),
        "cv_ap_std": float(np.std(fold_aps)),
        "cv_fold_aps": [round(x, 6) for x in fold_aps],
        "oof_metrics": oof_metrics,
    }


def save_full_customers(database_path: Path, df: pd.DataFrame) -> None:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(database_path) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS customers (
                customer_id TEXT PRIMARY KEY,
                gender TEXT NOT NULL,
                senior_citizen INTEGER NOT NULL,
                partner TEXT NOT NULL,
                dependents TEXT NOT NULL,
                tenure INTEGER NOT NULL,
                phone_service TEXT NOT NULL,
                multiple_lines TEXT NOT NULL,
                internet_service TEXT NOT NULL,
                online_security TEXT NOT NULL,
                online_backup TEXT NOT NULL,
                device_protection TEXT NOT NULL,
                tech_support TEXT NOT NULL,
                streaming_tv TEXT NOT NULL,
                streaming_movies TEXT NOT NULL,
                contract TEXT NOT NULL,
                paperless_billing TEXT NOT NULL,
                payment_method TEXT NOT NULL,
                monthly_charges REAL NOT NULL,
                total_charges REAL,
                churn TEXT NOT NULL,
                churn_flag INTEGER NOT NULL CHECK(churn_flag IN (0, 1))
            )
            """
        )
        connection.execute("DELETE FROM customers")
        rows = [
            (
                str(r["customerID"]),
                str(r["gender"]),
                int(r["SeniorCitizen"]),
                str(r["Partner"]),
                str(r["Dependents"]),
                int(round(float(r["tenure"]))),
                str(r["PhoneService"]),
                str(r["MultipleLines"]),
                str(r["InternetService"]),
                str(r["OnlineSecurity"]),
                str(r["OnlineBackup"]),
                str(r["DeviceProtection"]),
                str(r["TechSupport"]),
                str(r["StreamingTV"]),
                str(r["StreamingMovies"]),
                str(r["Contract"]),
                str(r["PaperlessBilling"]),
                str(r["PaymentMethod"]),
                float(r["MonthlyCharges"]),
                None if pd.isna(r["TotalCharges"]) else float(r["TotalCharges"]),
                str(r["Churn"]),
                1 if str(r["Churn"]) == "Yes" else 0,
            )
            for _, r in df.iterrows()
        ]
        connection.executemany(
            """
            INSERT INTO customers (
                customer_id, gender, senior_citizen, partner, dependents, tenure,
                phone_service, multiple_lines, internet_service, online_security,
                online_backup, device_protection, tech_support, streaming_tv,
                streaming_movies, contract, paperless_billing, payment_method,
                monthly_charges, total_charges, churn, churn_flag
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )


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
                str(row.customerID),
                str(row.contract),
                float(row.tenure),
                float(row.monthlyCharges),
                int(row.historicalChurn),
                float(row.riskScore),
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


def train(
    csv_path: Path = DEFAULT_CSV,
    artifact_dir: Path = DEFAULT_ARTIFACT_DIR,
    database_path: Path = DEFAULT_DATABASE,
) -> dict[str, Any]:
    if not csv_path.exists():
        raise FileNotFoundError(f"Real CSV not found: {csv_path}")

    df = validate_data(pd.read_csv(csv_path))
    y = df["Churn"].map({"Yes": 1, "No": 0}).astype(int)
    X = df[FEATURES].copy()

    neg_count = int((y == 0).sum())
    pos_count = int((y == 1).sum())
    scale_pos_weight = float(neg_count / max(1, pos_count))

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )

    outer_cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    candidates = _build_candidates(scale_pos_weight)

    model_comparisons: list[dict[str, Any]] = []
    cv_results: dict[str, float] = {}
    fitted_by_name: dict[str, dict[str, Any]] = {}

    for candidate in candidates:
        name = candidate["name"]
        features = candidate["features"]
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", FutureWarning)
            warnings.simplefilter("ignore", UserWarning)
            eval_res = _evaluate_candidate_nested_cv(candidate, X_train, y_train, outer_cv)
        fitted_model = eval_res["model"]
        test_probs = fitted_model.predict_proba(X_test[features])[:, 1]
        test_metrics = compute_classification_metrics(y_test, test_probs)

        cv_results[name] = float(eval_res["cv_ap_mean"])
        fitted_by_name[name] = {
            **eval_res,
            "features": features,
            "test_probs": test_probs,
            "test_metrics": test_metrics,
        }
        model_comparisons.append(
            {
                "name": name,
                "label": candidate["label"],
                "feature_count": len(features),
                "cv_average_precision": round(eval_res["cv_ap_mean"], 6),
                "cv_average_precision_std": round(eval_res["cv_ap_std"], 6),
                "cv_fold_aps": eval_res["cv_fold_aps"],
                "best_params": eval_res["best_params"],
                "cv_oof_metrics": eval_res["oof_metrics"],
                "test_metrics": test_metrics,
            }
        )

    # Select winner by 5-fold CV Average Precision; only replace v1 if CV AP exceeds v1 baseline
    best_cv_name = max(cv_results, key=lambda n: cv_results[n])
    v1_cv_ap = float(V1_BENCHMARK["cross_validation_average_precision"]["broad_logistic_regression"])
    if cv_results[best_cv_name] > v1_cv_ap:
        winner_name = best_cv_name
        model_version = "churn-model-v2"
        selection_reason = (
            f"{winner_name} achieved higher 5-fold CV Average Precision ({cv_results[winner_name]:.4f}) "
            f"than the v1 Logistic Regression benchmark ({v1_cv_ap:.4f})."
        )
    else:
        winner_name = "broad_logistic_regression"
        model_version = "churn-model-v1"
        selection_reason = (
            f"Retained broad_logistic_regression ({cv_results[winner_name]:.4f} CV AP) because no "
            f"candidate exceeded the v1 baseline ({v1_cv_ap:.4f})."
        )

    winner_bundle = fitted_by_name[winner_name]
    winner = winner_bundle["model"]
    winner_features: list[str] = winner_bundle["features"]
    risk_scores: np.ndarray = winner_bundle["test_probs"]
    winner_test_metrics: dict[str, Any] = winner_bundle["test_metrics"]

    ranked = pd.DataFrame(
        {
            "customerID": df.loc[X_test.index, "customerID"].astype(str),
            "contract": df.loc[X_test.index, "Contract"].astype(str),
            "tenure": df.loc[X_test.index, "tenure"].astype(float),
            "monthlyCharges": df.loc[X_test.index, "MonthlyCharges"].astype(float),
            "historicalChurn": y_test.astype(int),
            "riskScore": risk_scores,
        }
    ).sort_values(["riskScore", "customerID"], ascending=[False, True], kind="mergesort")

    # Save artifacts
    artifact_dir.mkdir(parents=True, exist_ok=True)
    database_path.parent.mkdir(parents=True, exist_ok=True)

    # Preserve v1 benchmark file for auditability
    (artifact_dir / "benchmarks_v1.json").write_text(
        json.dumps(V1_BENCHMARK, indent=2), encoding="utf-8"
    )
    joblib.dump(winner, artifact_dir / "model.joblib")

    # Background sample for runtime SHAP LinearExplainer/TreeExplainer
    X_bg = X_train[winner_features].sample(n=min(200, len(X_train)), random_state=42)
    joblib.dump(X_bg, artifact_dir / "shap_background.joblib")

    X_shap_sample = X_test[winner_features].sample(n=min(400, len(X_test)), random_state=42)
    shap_summary = compute_global_shap_summary(winner, X_shap_sample, X_bg)
    shap_summary["model_name"] = winner_name
    shap_summary["model_version"] = model_version
    (artifact_dir / "shap_summary.json").write_text(
        json.dumps(shap_summary, indent=2), encoding="utf-8"
    )

    feature_schema = {
        "model_version": model_version,
        "winner": winner_name,
        "features": winner_features,
        "numeric_features": NUMERIC_FEATURES if winner_name != "contract_tenure_logistic_baseline" else ["tenure"],
        "categorical_features": CATEGORICAL_FEATURES if winner_name != "contract_tenure_logistic_baseline" else ["Contract"],
        "excluded_features": sorted(EXCLUDED_COLUMNS),
        "target": "Churn (Yes=1, No=0)",
        "split": {
            "train_size": int(len(X_train)),
            "test_size": int(len(X_test)),
            "random_state": 42,
            "stratified": True,
            "test_set_reused_from_v1": True,
            "validation_note": (
                "The 20% held-out split (1,409 rows, random_state=42) matches the v1 benchmark split "
                "for controlled comparison. Hyperparameter tuning used inner CV on training rows only; "
                "future production releases should reserve fresh out-of-time/external validation data."
            ),
        },
    }
    (artifact_dir / "feature_schema.json").write_text(
        json.dumps(feature_schema, indent=2), encoding="utf-8"
    )

    metrics = {
        "model_version": model_version,
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "winner": winner_name,
        "selection_criterion": "5-fold stratified cross-validation average precision (training split only)",
        "selection_reason": selection_reason,
        "cross_validation_average_precision": cv_results,
        "test_average_precision": winner_test_metrics["average_precision"],
        "test_size": int(len(X_test)),
        "train_size": int(len(X_train)),
        "overall_churn_rate": float(y_test.mean()),
        "precision_at_50": winner_test_metrics["precision_at_50"],
        "precision_at_100": winner_test_metrics["precision_at_100"],
        "lift_at_100": winner_test_metrics["lift_at_100"],
        "top_100_count": int(min(100, len(ranked))),
        "winner_test_metrics": winner_test_metrics,
        "winner_cv_oof_metrics": winner_bundle["oof_metrics"],
        "model_comparisons": model_comparisons,
        "class_imbalance": {
            "total_records": int(len(df)),
            "positive_churn_count": pos_count,
            "negative_retained_count": neg_count,
            "positive_rate": round(pos_count / len(df), 6),
            "imbalance_ratio": round(scale_pos_weight, 3),
        },
        "previous_benchmark": V1_BENCHMARK,
        "split_governance": feature_schema["split"],
        "features_used": winner_features,
        "dataset": "full data/telco_churn.csv",
        "optional_engines": {
            "xgboost_available": HAS_XGBOOST,
            "lightgbm_available": HAS_LIGHTGBM,
        },
    }
    (artifact_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    save_full_customers(database_path, df)
    save_heldout_predictions(database_path, ranked)
    return metrics
