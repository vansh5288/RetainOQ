from __future__ import annotations

import sqlite3
import time
from pathlib import Path
from typing import Any


SQL_DIR = Path(__file__).resolve().parent.parent.parent / "sql"

QUERY_TITLES: dict[str, str] = {
    "01_overall_churn_rate": "Overall Churn Rate & Held-Out Summary",
    "02_churn_by_contract": "Churn Concentration by Contract Type",
    "03_churn_by_tenure_group": "Churn by Customer Tenure Cohort",
    "04_churn_by_payment_method": "Churn by Payment Method & Paperless Billing",
    "05_monthly_charges_by_segment": "Monthly Charges by Contract & Internet Segment",
    "06_internet_service_analysis": "Internet Service & Security Add-On Analysis",
    "07_high_risk_customer_ranking": "Top 50 High-Risk Held-Out Customer Ranking",
    "08_customer_segmentation": "Risk Tier x Value Tier Customer Segmentation",
    "09_monthly_charges_churn_risk": "Monthly Charge Bands vs. Churn Risk",
}


def list_sql_queries(sql_dir: Path = SQL_DIR) -> list[dict[str, str]]:
    if not sql_dir.exists():
        return []
    queries: list[dict[str, str]] = []
    for path in sorted(sql_dir.glob("*.sql")):
        query_id = path.stem
        sql_text = path.read_text(encoding="utf-8").strip()
        purpose_lines: list[str] = []
        for line in sql_text.splitlines():
            stripped = line.strip()
            if stripped.startswith("--"):
                cleaned = stripped.lstrip("-").strip()
                if cleaned.lower().startswith("purpose:"):
                    cleaned = cleaned[len("purpose:"):].strip()
                if cleaned and cleaned != path.name:
                    purpose_lines.append(cleaned)
            elif stripped:
                break
        queries.append(
            {
                "id": query_id,
                "filename": path.name,
                "title": QUERY_TITLES.get(query_id, query_id.replace("_", " ").title()),
                "description": " ".join(purpose_lines) or "SQL analytical query against churn.db",
                "sql": sql_text,
            }
        )
    return queries


def execute_sql_query(
    database_path: Path,
    query_id: str,
    sql_dir: Path = SQL_DIR,
) -> dict[str, Any]:
    queries = {q["id"]: q for q in list_sql_queries(sql_dir)}
    if query_id not in queries:
        raise KeyError(f"Unknown SQL query id: {query_id}")

    meta = queries[query_id]
    started = time.perf_counter()
    uri = f"file:{database_path.resolve()}?mode=ro"
    with sqlite3.connect(uri, uri=True) as connection:
        connection.row_factory = sqlite3.Row
        cursor = connection.execute(meta["sql"])
        columns = [desc[0] for desc in (cursor.description or [])]
        rows = [dict(row) for row in cursor.fetchall()]
    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)

    return {
        **meta,
        "columns": columns,
        "rows": rows,
        "row_count": len(rows),
        "execution_ms": elapsed_ms,
    }
