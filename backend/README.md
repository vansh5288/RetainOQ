# RetainIQ Backend

FastAPI + scikit-learn + SHAP analytics service for customer churn prediction, universal dataset profiling, SQL business analytics, and report generation.

## Setup (Windows PowerShell)

From the repository root:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Train & Evaluate Models

```powershell
.\.venv\Scripts\python.exe -m backend.training
```

This runs 5-fold stratified cross-validation across all candidate models, generates held-out metrics and SHAP summaries in `artifacts/`, and populates `data/churn.db`.

## Start FastAPI

```powershell
$env:FRONTEND_ORIGINS="http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --reload --host 127.0.0.1 --port 8000
```

Interactive OpenAPI documentation is available at `http://127.0.0.1:8000/docs`.

## Run Backend Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -q tests backend/tests
```
