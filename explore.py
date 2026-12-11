from pathlib import Path

import pandas as pd


PROJECT_DIR = Path(__file__).resolve().parent
CSV_PATH = PROJECT_DIR / "data" / "telco_churn.csv"

columns = ["customerID", "Contract", "tenure", "Churn"]
df = pd.read_csv(CSV_PATH)
print(df.loc[:, columns].head(3).to_string(index=False))

summary = (
    df.groupby("Contract", as_index=False)
    .agg(
        **{
            "Total customers": ("customerID", "size"),
            "Customers who left": ("Churn", lambda values: (values == "Yes").sum()),
        }
    )
)
summary["Churn rate (%)"] = (
    summary["Customers who left"] / summary["Total customers"] * 100
).round(1)
summary = summary.sort_values(
    "Churn rate (%)",
    ascending=False,
).reset_index(drop=True)

print()
print(summary.to_string(index=False))
