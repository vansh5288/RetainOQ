from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
import shap
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline


def _unwrap_estimator(classifier: Any) -> Any:
    if hasattr(classifier, "best_estimator_"):
        return classifier.best_estimator_
    return classifier


def _get_transformed_feature_names(preprocessor: Any, input_features: list[str]) -> list[str]:
    names: list[str] = []
    for name, transformer, cols in preprocessor.transformers_:
        if name == "remainder" or not cols:
            continue
        if name == "numeric":
            names.extend(list(cols))
        elif name == "categorical":
            ohe = transformer.named_steps.get("one_hot") if hasattr(transformer, "named_steps") else None
            if ohe is not None and hasattr(ohe, "get_feature_names_out"):
                names.extend(list(ohe.get_feature_names_out(cols)))
            else:
                names.extend(list(cols))
    return names or input_features


def _map_encoded_to_raw_feature(encoded_name: str, raw_features: list[str]) -> str:
    if encoded_name in raw_features:
        return encoded_name
    for feat in sorted(raw_features, key=len, reverse=True):
        if encoded_name.startswith(f"{feat}_"):
            return feat
    return encoded_name


def _format_value(feature: str, value: Any) -> str:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return "missing"
    if feature == "SeniorCitizen":
        return "Yes (1)" if int(float(value)) == 1 else "No (0)"
    if feature == "tenure":
        months = int(round(float(value)))
        return f"{months} {'month' if months == 1 else 'months'}"
    if feature in {"MonthlyCharges", "TotalCharges"}:
        return f"${float(value):,.2f}"
    return str(value)


def _human_reason(feature: str, value: Any, shap_value: float) -> str:
    direction = "associated with higher churn risk" if shap_value > 0 else "associated with lower churn risk"
    if feature == "Contract":
        return f"{value} contract ({direction})"
    if feature == "tenure":
        months = int(round(float(value))) if value is not None else 0
        if months <= 6 and shap_value > 0:
            return f"Short customer tenure ({months} mo)"
        if months >= 24 and shap_value < 0:
            return f"Established customer tenure ({months} mo)"
        return f"Customer tenure: {months} months"
    if feature == "MonthlyCharges":
        return f"Monthly charges (${float(value):,.2f}/mo)"
    if feature == "TotalCharges":
        return f"Cumulative spend (${float(value):,.2f})"
    if feature == "InternetService":
        return f"Internet service: {value}"
    if feature == "PaymentMethod":
        return f"Payment method: {value}"
    if feature == "PaperlessBilling":
        return f"Paperless billing: {value}"
    if feature in {"OnlineSecurity", "TechSupport", "OnlineBackup", "DeviceProtection"}:
        label = feature.replace("Online", "Online ").replace("Device", "Device ").replace("Tech", "Tech ").strip()
        return f"{label}: {value}"
    return f"{feature}: {_format_value(feature, value)}"


def _compute_shap_matrix(
    pipeline: Pipeline,
    X_rows: pd.DataFrame,
    X_background: pd.DataFrame,
) -> tuple[np.ndarray, float, list[str]]:
    preprocessor = pipeline.named_steps["preprocessor"]
    classifier = _unwrap_estimator(pipeline.named_steps["classifier"])

    raw_features = list(X_rows.columns)
    X_trans = np.asarray(preprocessor.transform(X_rows), dtype=float)
    X_bg_trans = np.asarray(preprocessor.transform(X_background), dtype=float)
    encoded_names = _get_transformed_feature_names(preprocessor, raw_features)

    if isinstance(classifier, LogisticRegression):
        explainer = shap.LinearExplainer(classifier, X_bg_trans)
        values = explainer.shap_values(X_trans)
        base_val = explainer.expected_value
    else:
        explainer = shap.TreeExplainer(classifier)
        values = explainer.shap_values(X_trans)
        base_val = explainer.expected_value

    arr = np.asarray(values, dtype=float)
    if arr.ndim == 3:
        # Binary tree explainers sometimes return (n_samples, n_features, 2)
        arr = arr[:, :, 1]
    if isinstance(base_val, (list, np.ndarray)):
        base_arr = np.asarray(base_val, dtype=float).ravel()
        base_scalar = float(base_arr[1] if len(base_arr) > 1 else base_arr[0])
    else:
        base_scalar = float(base_val)

    return arr, base_scalar, encoded_names


def aggregate_shap_by_raw_feature(
    shap_matrix: np.ndarray,
    encoded_names: list[str],
    raw_features: list[str],
) -> tuple[np.ndarray, list[str]]:
    raw_idx = {feat: idx for idx, feat in enumerate(raw_features)}
    grouped = np.zeros((shap_matrix.shape[0], len(raw_features)), dtype=float)
    for col_idx, enc_name in enumerate(encoded_names):
        raw_name = _map_encoded_to_raw_feature(enc_name, raw_features)
        if raw_name in raw_idx:
            grouped[:, raw_idx[raw_name]] += shap_matrix[:, col_idx]
    return grouped, raw_features


def compute_global_shap_summary(
    pipeline: Pipeline,
    X_sample: pd.DataFrame,
    X_background: pd.DataFrame,
) -> dict[str, Any]:
    raw_features = list(X_sample.columns)
    shap_matrix, base_value, encoded_names = _compute_shap_matrix(pipeline, X_sample, X_background)
    grouped, features = aggregate_shap_by_raw_feature(shap_matrix, encoded_names, raw_features)

    items: list[dict[str, Any]] = []
    mean_abs = np.mean(np.abs(grouped), axis=0)
    total_abs = float(np.sum(mean_abs)) or 1.0
    mean_signed = np.mean(grouped, axis=0)

    for idx, feat in enumerate(features):
        imp = float(mean_abs[idx])
        items.append(
            {
                "feature": feat,
                "mean_abs_shap": round(imp, 6),
                "relative_importance_pct": round((imp / total_abs) * 100.0, 2),
                "mean_signed_shap": round(float(mean_signed[idx]), 6),
                "max_positive_shap": round(float(np.max(grouped[:, idx])), 6),
                "max_negative_shap": round(float(np.min(grouped[:, idx])), 6),
            }
        )

    items.sort(key=lambda item: item["mean_abs_shap"], reverse=True)
    return {
        "method": "SHAP (LinearExplainer / TreeExplainer)",
        "sample_size": int(len(X_sample)),
        "base_value_log_odds": round(base_value, 6),
        "global_importance": items,
        "non_causal_note": (
            "SHAP contributions measure how each feature shifted the trained model's predicted "
            "churn log-odds relative to the training baseline; they reflect model associations, "
            "not proven causal effects."
        ),
    }


def explain_single_row(
    pipeline: Pipeline,
    row_df: pd.DataFrame,
    X_background: pd.DataFrame,
    top_n: int = 5,
) -> dict[str, Any]:
    raw_features = list(row_df.columns)
    shap_matrix, base_value, encoded_names = _compute_shap_matrix(pipeline, row_df, X_background)
    grouped, features = aggregate_shap_by_raw_feature(shap_matrix, encoded_names, raw_features)
    row_shap = grouped[0]
    row_series = row_df.iloc[0]

    contributions: list[dict[str, Any]] = []
    for idx, feat in enumerate(features):
        val = row_series[feat]
        s_val = float(row_shap[idx])
        contributions.append(
            {
                "feature": feat,
                "value": None if pd.isna(val) else (val.item() if hasattr(val, "item") else val),
                "display_value": _format_value(feat, val),
                "shap_value": round(s_val, 6),
                "abs_shap": round(abs(s_val), 6),
                "direction": "increases_risk" if s_val > 0 else ("decreases_risk" if s_val < 0 else "neutral"),
                "description": _human_reason(feat, val, s_val),
            }
        )

    increasing = sorted(
        [c for c in contributions if c["shap_value"] > 1e-6],
        key=lambda c: c["shap_value"],
        reverse=True,
    )[:top_n]
    decreasing = sorted(
        [c for c in contributions if c["shap_value"] < -1e-6],
        key=lambda c: c["shap_value"],
    )[:top_n]
    all_sorted = sorted(contributions, key=lambda c: c["abs_shap"], reverse=True)

    return {
        "base_value_log_odds": round(base_value, 6),
        "predicted_log_odds": round(float(base_value + np.sum(row_shap)), 6),
        "top_increasing_factors": increasing,
        "top_decreasing_factors": decreasing,
        "all_contributions": all_sorted,
        "non_causal_note": (
            "Contributing factors reflect SHAP feature attributions from the trained model "
            "and indicate predictive associations rather than proven causal mechanisms."
        ),
    }
