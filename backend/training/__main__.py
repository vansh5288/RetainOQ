import json

from backend.training.pipeline import train


if __name__ == "__main__":
    result = train()
    summary = {
        "model_version": result["model_version"],
        "winner": result["winner"],
        "selection_reason": result["selection_reason"],
        "cross_validation_average_precision": result["cross_validation_average_precision"],
        "test_average_precision": result["test_average_precision"],
        "precision_at_50": result["precision_at_50"],
        "precision_at_100": result["precision_at_100"],
        "lift_at_100": result["lift_at_100"],
    }
    print(json.dumps(summary, indent=2))
