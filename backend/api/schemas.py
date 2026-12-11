from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


YES_NO = Literal["Yes", "No"]
GENDER = Literal["Female", "Male"]
CONTRACT = Literal["Month-to-month", "One year", "Two year"]


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    gender: GENDER
    SeniorCitizen: Literal[0, 1]
    Partner: YES_NO
    Dependents: YES_NO
    tenure: float = Field(ge=0)
    PhoneService: YES_NO
    MultipleLines: Literal["No", "No phone service", "Yes"]
    InternetService: Literal["DSL", "Fiber optic", "No"]
    OnlineSecurity: Literal["No", "Yes", "No internet service"]
    OnlineBackup: Literal["No", "Yes", "No internet service"]
    DeviceProtection: Literal["No", "Yes", "No internet service"]
    TechSupport: Literal["No", "Yes", "No internet service"]
    StreamingTV: Literal["No", "Yes", "No internet service"]
    StreamingMovies: Literal["No", "Yes", "No internet service"]
    Contract: CONTRACT
    PaperlessBilling: YES_NO
    PaymentMethod: Literal[
        "Electronic check",
        "Mailed check",
        "Bank transfer (automatic)",
        "Credit card (automatic)",
    ]
    MonthlyCharges: float = Field(ge=0)
    TotalCharges: float = Field(ge=0)


class BatchPredictionRequest(BaseModel):
    rows: list[dict[str, Any]] = Field(min_length=1, max_length=10000)
    column_mapping: dict[str, str] = Field(default_factory=dict)
    id_column: str | None = None


class ReportExportRequest(BaseModel):
    datasetName: str
    datasetScope: str = ""
    activeFilter: str = "All"
    filteredRowCount: int = 0
    columnCount: int = 0
    completenessPct: float = 100.0
    duplicateRows: int = 0
    columnProfiles: list[dict[str, Any]] = Field(default_factory=list)
    modelMetrics: dict[str, Any] | None = None
    findings: list[str] = Field(default_factory=list)
    predictions: list[dict[str, Any]] = Field(default_factory=list)
