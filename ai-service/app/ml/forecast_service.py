
from pathlib import Path

import joblib
import pandas as pd

from app.ml.demand_data import generate_demand_data
from app.ml.demand_features import FEATURE_COLUMNS


BASE_DIR = Path(__file__).resolve().parents[2]
MODEL_PATH = BASE_DIR / "artifacts" / "demand_forecast.joblib"


def load_model():
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Trained model not found at {MODEL_PATH}. "
            "Run the training script first."
        )

    artifact = joblib.load(MODEL_PATH)

    return artifact["model"]


def forecast_product(model, history, days=7):
    history = history.sort_values("date").copy()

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
            "day_of_week": forecast_date.dayofweek,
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

    for sku, product_history in data.groupby("sku"):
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
            "warehouse": product["warehouse"],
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
