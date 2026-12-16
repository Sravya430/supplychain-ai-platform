
from pathlib import Path

import joblib
import pandas as pd

from app.ml.demand_data import generate_demand_data
from app.ml.demand_features import FEATURE_COLUMNS, validate_demand_data


BASE_DIR = Path(__file__).resolve().parents[2]
MODEL_PATH = BASE_DIR / "artifacts" / "demand_forecast.joblib"


def load_model():
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Trained model not found at {MODEL_PATH}. "
            "Run the training script first."
        )

    artifact = joblib.load(MODEL_PATH)
    if not isinstance(artifact, dict) or "model" not in artifact:
        raise ValueError("Forecast model artifact must contain a 'model' entry.")

    stored_features = artifact.get("features")
    if stored_features != FEATURE_COLUMNS:
        raise ValueError(
            "Forecast model artifact feature names or ordering do not match "
            f"the inference pipeline. Expected {FEATURE_COLUMNS}; got "
            f"{stored_features}. Retrain the model."
        )

    return artifact["model"]


def forecast_product(model, history, days=7):
    if not isinstance(days, int) or days < 1:
        raise ValueError("days must be a positive integer.")

    history = validate_demand_data(history).sort_values("date").copy()
    if len(history[["sku", "warehouse"]].drop_duplicates()) != 1:
        raise ValueError(
            "Forecast history must contain exactly one SKU/warehouse series."
        )

    demand_values = history["demand_quantity"].astype(float).tolist()

    if len(demand_values) < 14:
        raise ValueError("At least 14 historical observations are required.")

    last_date = pd.to_datetime(history["date"].max())

    predictions = []

    for day in range(1, days + 1):
        forecast_date = last_date + pd.Timedelta(days=day)

        features = {
            "lag_1": demand_values[-1],
            "lag_7": demand_values[-7],
            "lag_14": demand_values[-14],
            "rolling_mean_7": sum(demand_values[-7:]) / 7,
            "rolling_mean_14": sum(demand_values[-14:]) / 14,
            "day_of_week": forecast_date.day_of_week,
            "month": forecast_date.month,
        }

        feature_df = pd.DataFrame(
            [[features[column] for column in FEATURE_COLUMNS]],
            columns=FEATURE_COLUMNS,
        )

        predicted_demand = max(
            0,
            round(float(model.predict(feature_df)[0])),
        )

        predictions.append({
            "date": forecast_date.date().isoformat(),
            "day": day,
            "predicted_demand": predicted_demand,
        })

        # Feed today's prediction into tomorrow's input.
        demand_values.append(predicted_demand)

    return predictions


def generate_seven_day_forecast():
    model = load_model()

    # Generate simulated historical data locally.
    data = generate_demand_data(days=180)

    results = []

    for (sku, warehouse), product_history in data.groupby(
        ["sku", "warehouse"],
        sort=True,
    ):
        predictions = forecast_product(
            model=model,
            history=product_history,
            days=7,
        )

        product = product_history.iloc[0]

        results.append({
            "sku": sku,
            "product_name": product["product_name"],
            "category": product["category"],
            "warehouse": warehouse,
            "data_origin": "SIMULATED",
            "forecast": predictions,
            "total_predicted_demand": sum(
                item["predicted_demand"] for item in predictions
            ),
        })

    return {
        "forecast_horizon_days": 7,
        "products_forecasted": len(results),
        "data_origin": "SIMULATED",
        "results": results,
    }
