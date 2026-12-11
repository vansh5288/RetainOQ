from pathlib import Path

import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


PROJECT_DIR = Path(__file__).resolve().parent
CSV_PATH = PROJECT_DIR / "data" / "telco_churn.csv"

df = pd.read_csv(CSV_PATH)
y = df["Churn"].map({"Yes": 1, "No": 0})
X = df[["Contract", "tenure"]]

X_train, X_test, y_train, y_test = train_test_split(
    X,
    y,
    test_size=0.20,
    random_state=42,
    stratify=y,
)

preprocessor = ColumnTransformer(
    transformers=[
        ("contract", OneHotEncoder(handle_unknown="ignore"), ["Contract"]),
        ("tenure", StandardScaler(), ["tenure"]),
    ]
)

model = Pipeline(
    steps=[
        ("preprocessor", preprocessor),
        (
            "classifier",
            LogisticRegression(random_state=42, max_iter=1000),
        ),
    ]
)

model.fit(X_train, y_train)

test_results = X_test.copy()
test_results["customerID"] = df.loc[X_test.index, "customerID"]
test_results["actual"] = y_test
test_results["risk_score"] = model.predict_proba(X_test)[:, 1]
test_results = test_results.sort_values("risk_score", ascending=False)

print("Five highest-scoring test customers:")
print(
    test_results.head(5)
    .assign(actual=lambda rows: rows["actual"].map({1: "Yes", 0: "No"}))
    .assign(risk_score=lambda rows: (rows["risk_score"] * 100).round(1).astype(str) + "%")
    [["customerID", "Contract", "tenure", "risk_score", "actual"]]
    .rename(
        columns={
            "customerID": "Customer ID",
            "Contract": "Contract",
            "tenure": "Tenure",
            "risk_score": "Risk score",
            "actual": "Actual outcome",
        }
    )
    .to_string(index=False)
)

top_100 = test_results.head(100)
top_100_left = int(top_100["actual"].sum())
top_100_left_pct = top_100_left / len(top_100) * 100
all_test_left_pct = y_test.mean() * 100

print()
print(
    f"Among the 100 highest-scoring test customers, "
    f"{top_100_left} actually left ({top_100_left_pct:.1f}%). "
    f"Across all test customers, {all_test_left_pct:.1f}% actually left."
)
