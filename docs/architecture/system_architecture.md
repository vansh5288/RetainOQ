# RetainIQ System Architecture

## End-to-End Pipeline Overview

```mermaid
flowchart LR
    U[User Interaction] --> FE[React 19 + TypeScript + Tailwind Frontend :3000]
    FE -->|REST JSON / Multipart| API[FastAPI Backend :8000]
    API --> PP[Data Validation & Preprocessing]
    PP --> ML[Trained Scikit-Learn / XGBoost Pipeline]
    ML --> SHAP[SHAP Explainer Linear / Tree]
    API --> SQL[(SQLite data/churn.db)]
    API --> EXP[Report Export PDF / XLSX / CSV]
    ML --> API
    SHAP --> API
    SQL --> API
    EXP --> API
    API -->|Predictions, Metrics, SQL & Reports| FE
```

## Components

1. **Frontend (`src/`)**: React 19 + Vite + Tailwind CSS v4 + Motion SPA served on `http://localhost:3000` (with fallback support for `127.0.0.1:3000` and `5173`). Organizes 9 functional pages under `src/pages/` and `src/components/`, typed API clients in `src/services/api.ts`, and universal tabular utilities in `src/utils/tabular.ts`.
2. **Backend API (`backend/app.py`, `backend/api/`)**: FastAPI service with lifespan artifact loading, CORS configured via `FRONTEND_ORIGINS`, Pydantic strict validation (`extra="forbid"`), and REST endpoints for scoring, SHAP attributions, SQL execution, Excel parsing, and PDF/XLSX/CSV export.
3. **Training & Explainability (`backend/training/`, `backend/services/explainer.py`)**: Stratified 80/20 split (`random_state=42`), 5-fold stratified nested cross-validation optimizing Average Precision inside training folds only, calibration assessment (ECE, Brier), and SHAP feature attribution aggregated across one-hot encoded categorical variables.
4. **Persistence (`data/churn.db`, `artifacts/`)**: SQLite stores both `customers` (7,043 full historical records) and `heldout_predictions` (1,409 held-out evaluation records); `artifacts/` stores the serialized model pipeline, SHAP background sample, global SHAP summary, feature schema, and versioned metrics.
