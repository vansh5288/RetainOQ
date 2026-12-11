# RetainIQ — Customer Churn Prediction & Data Analytics

RetainIQ is an end-to-end data science platform that combines exploratory data analysis, machine learning and interactive business analytics to identify customers at risk of churn and support customer retention decisions.

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-006D70)](.github/workflows/ci.yml)
[![Python](https://img.shields.io/badge/Python-3.12%2B-006D70)](#technology-stack)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.166-139D91)](#technology-stack)
[![React](https://img.shields.io/badge/React-19%20%2B%20TypeScript-17212B)](#technology-stack)

---

## 1. Project Overview

RetainIQ integrates a reproducible Python ML pipeline (`scikit-learn`, `XGBoost`, `LightGBM`, `SHAP`), a FastAPI prediction and analytics backend backed by SQLite, and a 9-page React + TypeScript analytics workbench. It supports two distinct modes without conflating them:

1. **Telecom Churn Prediction & Explainability** trained and evaluated on the IBM Telco Customer Churn benchmark (`data/telco_churn.csv`, 7,043 accounts).
2. **Universal Tabular Data Import & Quality Profiling** for arbitrary CSV, Excel (`.xlsx` with multi-sheet selection), JSON record arrays, and TSV files, featuring IQR outlier detection, Pearson correlation analysis, explicit user-triggered cleaning, and automatic schema-aware charts.

---

## 2. Business Problem

Acquiring a new telecommunications customer costs substantially more than retaining an existing subscriber, yet retention teams operate with finite outreach capacity. Rather than treating churn prediction as an unranked binary classification task, RetainIQ frames churn as a **top-K ranking and probability calibration problem**:

- Identify the highest-risk accounts within a fixed outreach budget (`Precision@50`, `Precision@100`, `Lift@100`).
- Surface transparent feature attributions (`SHAP`) so retention teams understand which observed contract, tenure, and billing attributes drive each score.
- Enforce strict evaluation integrity: never fabricate metrics, never score unrelated business schemas with a telecom model, and clearly distinguish scenario simulations from proven causal retention lift.

---

## 3. Key Results

### Preserved v1 Baseline (`churn-model-v1`)

| Metric | Value |
| --- | --- |
| Winning Model (v1) | Full-feature Logistic Regression (`broad_logistic_regression`) |
| Input Features | 19 |
| 5-Fold CV Average Precision | Contract & tenure baseline: **0.5158** · Full Logistic Regression: **0.6614** · Random Forest: **0.6100** |
| Held-out Test Samples | 1,409 (overall churn rate: **26.54%**) |
| Held-out Average Precision | **0.6334** |
| Precision@100 | **73%** |
| Lift@100 | **2.75x** |

> **v1 Business Interpretation:** The model identified 73 actual churners among the 100 highest-ranked customers, achieving 2.75 times the churn concentration expected from random selection.

### Upgraded v2 Evaluation (`churn-model-v2`)

After adding nested hyperparameter tuning inside training folds only and benchmarking gradient-boosted trees (`XGBoost` and `LightGBM`) on the same 5-fold stratified CV split (`5,634` training accounts):

| Metric | Value |
| --- | --- |
| Selected Model (v2) | **XGBoost Classifier** (`xgboost_classifier`) |
| Selection Criterion | 5-Fold Stratified CV Average Precision (**0.6706** vs. v1 **0.6614**) |
| Held-out Average Precision (PR-AUC) | **0.6598** |
| Held-out ROC-AUC | **0.8471** |
| Held-out Precision@50 / Precision@100 | **80.0%** / **80.0%** |
| Held-out Lift@100 | **3.01x** (80 actual churners in top 100 ranked accounts) |
| Expected Calibration Error (ECE) | **0.0185** (Brier score: **0.1350**) |

*Note: Average Precision (PR-AUC) measures ranking quality across precision-recall thresholds and is distinct from thresholded classification accuracy (80.91% at 0.50).*

---

## 4. Dashboard Screenshots

| Overview & Dataset Profiling | Data Quality & Correlations |
| --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Data Quality](docs/screenshots/data_quality.png) |

| Churn Predictions & Live Scorer | Model Performance Comparison |
| --- | --- |
| ![Churn Predictions](docs/screenshots/churn_predictions.png) | ![Model Performance](docs/screenshots/model_performance.png) |

| Explainable AI (SHAP) | Business Insights & SQL Explorer |
| --- | --- |
| ![Explainable AI](docs/screenshots/explainable_ai.png) | ![Business Insights](docs/screenshots/business_insights.png) |

---

## 5. Features

- **Overview (`Overview`)**: Schema profile by column type, interactive segment filtering, dynamic charts adapted to detected column types, and sortable column quality summary.
- **Universal Data Import (`Import & Analyze`)**: Drag-and-drop and file browser for `.csv`, `.xlsx` (multi-sheet selector), `.json` record arrays, and `.tsv`; preserves leading-zero identifiers; interactive column type correction; telecom column mapper & batch scoring (`POST /api/predict/batch`) with separate invalid-row reporting.
- **Data Quality & Cleaning (`Data Quality`)**: Completeness score, duplicate detection, IQR outlier bounds (`Q1 - 1.5*IQR` to `Q3 + 1.5*IQR`), full descriptive statistics, Pearson correlation heatmap, explicit user-triggered cleaning transformations, undo/restore to original data, and CSV download.
- **Churn Predictions (`Churn Predictions`)**: Ranked held-out or batch-scored telecom accounts, outreach budget slider, risk-tier & contract filters, single-account live scorer (`POST /api/predict`), and strict non-telecom schema guard.
- **Customer Explorer (`Customer Explorer`)**: Paginated, filterable SQLite customer directory (`7,043` historical records or `1,409` held-out records) with profile inspection.
- **Model Performance (`Model Performance`)**: 5-model CV and held-out comparison table, interactive ROC curve, confusion matrix, 10-bin probability calibration reliability view, v1 benchmark comparison, and `"Evaluation unavailable — actual outcomes required."` guard for unlabeled datasets.
- **Explainable AI (`Explainable AI`)**: Global SHAP importance aggregated across one-hot encoded categories and local per-customer risk-increasing vs. risk-decreasing factor breakdowns.
- **Business Insights (`Business Insights`)**: Live SQL query runner executing 9 documented `.sql` files against `data/churn.db` plus a scenario-based Retention Budget Simulator.
- **Report Generation (`Reports`)**: Downloadable **PDF** analysis reports, multi-sheet **Excel (`.xlsx`)** workbooks, and **CSV** prediction exports synchronized with active dashboard filters.

---

## 6. Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Motion
- **Backend**: FastAPI, Uvicorn, Pydantic v2, SQLite (`sqlite3`)
- **Machine Learning & Explainability**: scikit-learn, XGBoost, LightGBM, SHAP, pandas, numpy, joblib
- **File Parsing & Reporting**: openpyxl, fpdf2, python-multipart
- **Notebooks & Visualization**: Jupyter (`nbconvert`, `ipykernel`), matplotlib, seaborn
- **Testing & CI**: pytest, httpx/TestClient, Vitest, React Testing Library, GitHub Actions

---

## 7. Dataset Description and Original Source

- **Source**: IBM Telco Customer Churn dataset (`data/telco_churn.csv`, `7,043` rows, `21` original columns plus trailing malformed fields in the raw source that are explicitly excluded).
- **Target**: `Churn` (`Yes` = 1,869 accounts / `26.54%`; `No` = 5,174 accounts / `73.46%`; class imbalance ratio `2.77:1`).
- **Model Input Features (19)**:
  - **Numeric (4)**: `SeniorCitizen`, `tenure`, `MonthlyCharges`, `TotalCharges`
  - **Categorical (15)**: `gender`, `Partner`, `Dependents`, `PhoneService`, `MultipleLines`, `InternetService`, `OnlineSecurity`, `OnlineBackup`, `DeviceProtection`, `TechSupport`, `StreamingTV`, `StreamingMovies`, `Contract`, `PaperlessBilling`, `PaymentMethod`
- **Excluded Columns**: `customerID`, `Churn`, `Churn Reason`, `ChurnReason`, and trailing unnamed fields (`Unnamed: 21`, `Unnamed: 22`).

---

## 8. Exploratory Data Analysis

The executed notebook [`notebooks/telco_churn_eda.ipynb`](notebooks/telco_churn_eda.ipynb) documents schema validation, distributions, and correlations:

- **Missingness**: Exactly 11 rows contain blank `TotalCharges`; all 11 correspond to zero-tenure customers (`tenure == 0`). Zero duplicate `customerID` values exist.
- **Contract Association**: Month-to-month contracts account for 3,875 customers with a **42.71%** historical churn rate, versus **11.27%** for One-year and **2.83%** for Two-year contracts.
- **Tenure & Charges**: Historical churners concentrate in early tenure months and higher monthly charge tiers (e.g., Fiber optic without security/support add-ons).

---

## 9. Data Preprocessing

Implemented in [`backend/preprocessing/telco.py`](backend/preprocessing/telco.py):

- Strict schema validation (`customerID` uniqueness, valid `Churn` labels, numeric coercion of `TotalCharges`).
- All imputation (`SimpleImputer(strategy="median")` for numeric, `SimpleImputer(strategy="most_frequent")` for categorical), `StandardScaler` (for linear models), and `OneHotEncoder(handle_unknown="ignore")` are encapsulated inside `sklearn.pipeline.Pipeline` / `ColumnTransformer` objects fit **exclusively inside training folds** to prevent data leakage.

---

## 10. Machine Learning Methodology

Implemented in [`backend/training/pipeline.py`](backend/training/pipeline.py):

1. **Stratified Split**: 80/20 stratified train/test split (`random_state=42` -> 5,634 train / 1,409 held-out test).
2. **Leakage-Free Nested Cross-Validation**: 5-fold stratified outer CV (`StratifiedKFold(n_splits=5, shuffle=True, random_state=42)`) with 3-fold inner `GridSearchCV` optimizing `average_precision` strictly on training folds.
3. **Model Versioning & Promotion Guard**: Preserves `artifacts/benchmarks_v1.json`; only promotes a candidate over `churn-model-v1` when 5-fold CV Average Precision exceeds the v1 baseline (`0.6614`).
4. **Split Governance**: Reuses the 1,409-row v1 test split (`test_set_reused_from_v1: true`) for controlled v1-vs-v2 comparison. New production claims should be validated on fresh out-of-time or external data.

---

## 11. Model Comparison

Measured results from `artifacts/metrics.json`:

| Model | 5-Fold CV AP | Test AP | ROC-AUC | Accuracy | Precision | Recall | F1 | P@50 | P@100 | Lift@100 | ECE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Contract & Tenure Baseline | 0.5158 | 0.5462 | 0.7983 | 73.5% | 0.0% | 0.0% | 0.0000 | 72.0% | 66.0% | 2.49x | 0.0185 |
| Random Forest (Tuned) | 0.6591 | 0.6556 | 0.8447 | 78.2% | 57.1% | 70.1% | 0.6294 | 86.0% | 78.0% | 2.94x | 0.1461 |
| Full Logistic Regression (Tuned) | 0.6616 | 0.6348 | 0.8419 | 80.5% | 65.6% | 55.3% | 0.5991 | 76.0% | 74.0% | 2.79x | 0.0255 |
| LightGBM Classifier (Tuned) | 0.6646 | **0.6618** | **0.8476** | 80.1% | 65.8% | 51.9% | 0.5796 | 80.0% | 79.0% | 2.98x | **0.0164** |
| **XGBoost Classifier (Winner)** | **0.6706** | 0.6598 | 0.8471 | **80.9%** | **67.3%** | 54.6% | 0.6027 | 80.0% | **80.0%** | **3.01x** | 0.0185 |

*Note: Random Forest uses `class_weight="balanced"`, which boosts recall (70.1%) at a 0.50 threshold while shifting predicted probabilities upward (higher ECE of 0.1461).*

---

## 12. Explainable AI

Implemented in [`backend/services/explainer.py`](backend/services/explainer.py) using `shap.TreeExplainer` (and `shap.LinearExplainer` for linear pipelines):

- **Global SHAP Importance** (top 5 of 19 features on 400 held-out accounts):
  1. `Contract`: **28.22%** (`mean |SHAP| = 0.7989`)
  2. `tenure`: **14.40%** (`mean |SHAP| = 0.4077`)
  3. `OnlineSecurity`: **9.11%** (`mean |SHAP| = 0.2579`)
  4. `MonthlyCharges`: **8.58%** (`mean |SHAP| = 0.2430`)
  5. `InternetService`: **7.65%** (`mean |SHAP| = 0.2167`)
- **Local Explanations**: Every `/api/explain/{customer_id}` and `/api/predict` response separates top risk-increasing (`SHAP > 0`) and risk-decreasing (`SHAP < 0`) factors and explicitly notes that attributions represent model associations rather than proven causal effects.

---

## 13. SQL Business Analysis

Nine documented queries in [`sql/`](sql/) execute in read-only mode against `data/churn.db` (`customers` and `heldout_predictions` tables) using CTEs, `CASE` expressions, `INNER JOIN`, and window functions (`OVER ()`, `ROW_NUMBER()`, `NTILE()`, `RANK()`):

- [`01_overall_churn_rate.sql`](sql/01_overall_churn_rate.sql) — Historical vs. held-out churn KPIs
- [`02_churn_by_contract.sql`](sql/02_churn_by_contract.sql) — Churn rate and share of total churn by contract
- [`03_churn_by_tenure_group.sql`](sql/03_churn_by_tenure_group.sql) — Tenure cohort churn and cumulative churn share
- [`04_churn_by_payment_method.sql`](sql/04_churn_by_payment_method.sql) — Payment method ranking and paperless billing rate
- [`05_monthly_charges_by_segment.sql`](sql/05_monthly_charges_by_segment.sql) — Monthly charge distribution by Contract × InternetService
- [`06_internet_service_analysis.sql`](sql/06_internet_service_analysis.sql) — Security & tech support add-on segmentation
- [`07_high_risk_customer_ranking.sql`](sql/07_high_risk_customer_ranking.sql) — Top 50 held-out customer ranking via window functions
- [`08_customer_segmentation.sql`](sql/08_customer_segmentation.sql) — Risk Tier × Value Tier matrix
- [`09_monthly_charges_churn_risk.sql`](sql/09_monthly_charges_churn_risk.sql) — Billing bands vs. predicted risk and observed churn

---

## 14. System Architecture

```mermaid
flowchart LR
    U[User Interaction] --> FE[React Frontend :3000]
    FE -->|REST JSON & File Uploads| API[FastAPI Backend :8000]
    API --> PP[Data Validation & Preprocessing]
    PP --> ML[Trained XGBoost / Scikit-Learn Pipeline]
    ML --> SHAP[SHAP Explainer]
    API --> DB[(SQLite data/churn.db)]
    API --> RPT[Report Generator PDF / XLSX / CSV]
    ML --> API
    SHAP --> API
    DB --> API
    RPT --> API
    API -->|Predictions, Metrics, SQL & Reports| FE
```

---

## 15. Project Structure

```text
RetainOQ/
├── .github/workflows/ci.yml        # Automated CI for backend, frontend, lint & build
├── artifacts/                      # Trained model, SHAP background, schema & metrics
├── backend/
│   ├── api/schemas.py              # Pydantic request/response contracts
│   ├── preprocessing/telco.py      # Validation & ColumnTransformer builders
│   ├── services/                   # SHAP explainer, SQL runner, Excel & report exports
│   ├── training/                   # Nested CV training, evaluation & SQLite loader
│   ├── tests/test_platform.py      # Platform integration tests
│   └── app.py                      # FastAPI application factory
├── data/telco_churn.csv            # Original Telco dataset (preserved)
├── docs/
│   ├── architecture/               # Architecture documentation
│   └── screenshots/                # Verified UI screenshots
├── notebooks/telco_churn_eda.ipynb # Executed exploratory data analysis notebook
├── sql/                            # 9 documented SQL analytics queries
├── src/
│   ├── components/                 # Reusable UI views, charts, modals, navigation
│   ├── data/datasets.ts            # Demo sample datasets (clearly labeled)
│   ├── pages/                      # Data Quality, Explorer, SHAP, Insights, Reports
│   ├── services/api.ts             # Typed API client with retry logic
│   ├── types/dataset.ts            # Shared TypeScript interfaces
│   └── utils/tabular.ts            # Universal CSV/TSV/JSON parser, IQR, correlation
├── tests/test_api.py               # Core API validation and ranking tests
├── .env.example                    # Environment configuration template
├── package.json                    # Frontend scripts & dependencies (retainiq)
├── requirements.txt                # Pinned Python dependencies
└── README.md
```

---

## 16. Installation and Setup (Windows PowerShell)

1. **Clone the repository:**
   ```powershell
   git clone https://github.com/vansh5288/RetainOQ.git
   cd RetainOQ
   ```

2. **Create a Python virtual environment and install dependencies:**
   ```powershell
   py -m venv .venv
   .\.venv\Scripts\python.exe -m pip install --upgrade pip
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

3. **Install frontend dependencies:**
   ```powershell
   npm install
   ```

4. **Configure environment variables (optional defaults provided in `.env.example`):**
   ```powershell
   Copy-Item .env.example .env
   ```

5. **Train the ML pipeline, generate artifacts (`artifacts/`) and populate SQLite (`data/churn.db`):**
   ```powershell
   .\.venv\Scripts\python.exe -m backend.training
   ```

6. **Start the FastAPI backend (Terminal 1):**
   ```powershell
   $env:FRONTEND_ORIGINS="http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
   .\.venv\Scripts\python.exe -m uvicorn backend.app:app --reload --host 127.0.0.1 --port 8000
   ```

7. **Start the Vite frontend (Terminal 2):**
   ```powershell
   npm run dev
   ```
   Open `http://localhost:3000` in your browser, and open Swagger API docs at `http://127.0.0.1:8000/docs`.

8. **Run all tests:**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest -q tests backend/tests
   npm run lint
   npm test
   npm run build
   ```

---

## 17. API Documentation

| Method & Endpoint | Description |
| --- | --- |
| `GET /api/health` | Service, model, SHAP, and SQLite readiness status |
| `GET /api/overview` | Historical dataset totals and contract churn breakdown |
| `GET /api/retention?contract=all&budget=100` | Top-K ranked held-out accounts with segment summary |
| `GET /api/customers` | Paginated, filterable customer directory from SQLite |
| `GET /api/customers/{customer_id}` | Single customer record and attributes |
| `GET /api/explain/global` | Global SHAP feature importance summary |
| `GET /api/explain/{customer_id}` | Local SHAP risk-increasing and risk-decreasing factors |
| `POST /api/predict` | Live single-customer churn probability and SHAP explanation |
| `POST /api/predict/batch` | Mapped batch prediction with separate invalid-row report |
| `GET /api/model/metrics` | Measured 5-model comparison, ROC/PR/calibration, v1 baseline |
| `POST /api/datasets/excel-sheets` | List worksheet names from an uploaded `.xlsx` file |
| `POST /api/datasets/parse-excel` | Parse selected `.xlsx` worksheet preserving leading zeros |
| `GET /api/sql/queries` | List documented SQL analytics queries |
| `GET /api/sql/run/{query_id}` | Execute read-only SQL query against `data/churn.db` |
| `POST /api/reports/{pdf\|excel\|csv}` | Generate filtered PDF, Excel, or CSV report |

**Example `POST /api/predict` Request (PowerShell):**

```powershell
$body = @{
  gender="Female"; SeniorCitizen=0; Partner="No"; Dependents="No"; tenure=2
  PhoneService="Yes"; MultipleLines="No"; InternetService="Fiber optic"
  OnlineSecurity="No"; OnlineBackup="No"; DeviceProtection="No"
  TechSupport="No"; StreamingTV="Yes"; StreamingMovies="Yes"
  Contract="Month-to-month"; PaperlessBilling="Yes"
  PaymentMethod="Electronic check"; MonthlyCharges=89.50; TotalCharges=179.00
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/api/predict" -ContentType "application/json" -Body $body
```

**Example Response:**

```json
{
  "riskScore": 0.7852,
  "riskTier": "High",
  "modelVersion": "churn-model-v2",
  "explanation": {
    "base_value_log_odds": -1.030055,
    "predicted_log_odds": 1.2962,
    "top_increasing_factors": [
      {
        "feature": "Contract",
        "display_value": "Month-to-month",
        "shap_value": 0.7812,
        "description": "Month-to-month contract (associated with higher churn risk)"
      }
    ],
    "top_decreasing_factors": []
  }
}
```

---

## 18. Testing

- **Backend (`pytest`)**: `13 passed` across [`tests/test_api.py`](tests/test_api.py) and [`backend/tests/test_platform.py`](backend/tests/test_platform.py), covering input validation, deterministic ranking, missing-artifact degradation, missing-value validation, SHAP explanations, batch scoring with invalid rows, `.xlsx` multi-sheet parsing with leading-zero ID preservation, all 9 SQL queries, and PDF/XLSX/CSV report generation.
- **Frontend (`vitest` + `tsc`)**: `6 passed` in [`src/App.test.tsx`](src/App.test.tsx) plus zero TypeScript errors (`tsc --noEmit`), verifying live API connection, offline fallback & retry recovery, filtering, budget slider, live scoring, ML integrity guards (`Evaluation unavailable — actual outcomes required.`), SQL explorer, SHAP view, Reports, and CSV/TSV/JSON parsing + cleaning.

---

## 19. Limitations

- **Domain Specificity**: The trained churn model applies only to telecommunications customer schemas matching the 19 Telco features. Unrelated datasets receive general profiling and charting, never churn scores.
- **Historical Benchmark Dataset**: Evaluated on the 7,043-row IBM Telco Customer Churn sample (`20%` held-out test set of 1,409 records reused from v1 for controlled benchmarking). External/out-of-time validation on live production data is required before deployment.
- **Observational Associations, Not Causation**: SHAP explanations and SQL segment correlations reflect predictive patterns in historical data; controlled A/B retention experiments are required to measure actual intervention lift.

---

## 20. Future Improvements

- Reserve an out-of-time validation cohort when evaluating post-v2 models.
- Add probability recalibration (`CalibratedClassifierCV`) comparison and threshold-cost optimization curves.
- Add automated data-drift monitoring for uploaded production telecom batches.

---

## 21. Author

**Vansh Babbar**  
B.Tech Computer Science and Engineering (Data Science)  
SRM Institute of Science and Technology, Delhi NCR  
GitHub: [https://github.com/vansh5288](https://github.com/vansh5288)
