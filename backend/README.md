# Customer Churn Backend

This backend uses the real CSV in `data/telco_churn.csv` and does not change any frontend files.

The exact broad model features are:

- Numeric: `SeniorCitizen`, `tenure`, `MonthlyCharges`, `TotalCharges`
- Categorical: `gender`, `Partner`, `Dependents`, `PhoneService`, `MultipleLines`, `InternetService`, `OnlineSecurity`, `OnlineBackup`, `DeviceProtection`, `TechSupport`, `StreamingTV`, `StreamingMovies`, `Contract`, `PaperlessBilling`, `PaymentMethod`

Excluded from model inputs: `customerID`, `Churn`, and any churn reason or precomputed-score columns. The malformed trailing fields in the supplied CSV are ignored.

## Windows PowerShell setup

From the project directory:

```powershell
cd "C:\Users\Vansh Babbar\Desktop\Customer Churn Prediction"
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Train the model

```powershell
.\.venv\Scripts\python.exe -m backend.training
```

This writes `artifacts/model.joblib`, `artifacts/feature_schema.json`, `artifacts/metrics.json`, and replaces held-out rows in `data/churn.db`.

## Start FastAPI

```powershell
$env:FRONTEND_ORIGINS="http://localhost:5173"
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --reload --host 127.0.0.1 --port 8000
```

Open Swagger at `http://127.0.0.1:8000/docs`.

For a permanent shell setting, use:

```powershell
[Environment]::SetEnvironmentVariable("FRONTEND_ORIGINS","http://localhost:5173","User")
```

Optional artifact paths:

```powershell
$env:CHURN_ARTIFACT_DIR="C:\path\to\artifacts"
$env:CHURN_DATABASE_PATH="C:\path\to\churn.db"
$env:CHURN_CSV_PATH="C:\path\to\telco_churn.csv"
```

## Run tests

```powershell
.\.venv\Scripts\python.exe -m pytest -q tests
```

## Prediction example

```powershell
$body = @{
  gender="Female"; SeniorCitizen=0; Partner="Yes"; Dependents="No"; tenure=12
  PhoneService="Yes"; MultipleLines="No"; InternetService="DSL"
  OnlineSecurity="No"; OnlineBackup="Yes"; DeviceProtection="No"
  TechSupport="No"; StreamingTV="Yes"; StreamingMovies="No"
  Contract="Month-to-month"; PaperlessBilling="Yes"
  PaymentMethod="Electronic check"; MonthlyCharges=70.35; TotalCharges=840.50
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/api/predict" -ContentType "application/json" -Body $body
```

Example prediction response:

```json
{"riskScore": 0.62, "modelVersion": "churn-model-v1"}
```

Example retention response:

```json
{
  "contract": "Month-to-month",
  "budget": 100,
  "returned_count": 100,
  "segment_size": 3875,
  "segment_historical_churn_count": 1655,
  "segment_historical_churn_rate": 0.427096774,
  "historical_churn_count": 74,
  "historical_churn_rate": 0.74,
  "customers": [
    {
      "customerID": "1234-ABCDE",
      "contract": "Month-to-month",
      "tenure": 3,
      "monthlyCharges": 85.2,
      "riskScore": 0.91
    }
  ]
}
```

Example overview response:

```json
{
  "dataset": "full telco_churn.csv",
  "dataset_scope": "complete historical CSV; all customers",
  "total_customers": 7043,
  "historical_churn_count": 1869,
  "historical_churn_rate": 0.2653698707936959,
  "by_contract": []
}
```
