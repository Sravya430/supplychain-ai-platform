
from pathlib import Path
from importlib.metadata import PackageNotFoundError, version
import platform

import joblib
import pandas as pd

from app.ml.demand_data import generate_demand_data
from app.ml.demand_features import FEATURE_COLUMNS, validate_demand_data


BASE_DIR = Path(__file__).resolve().parents[2]
MODEL_PATH = BASE_DIR / "artifacts" / "demand_forecast.joblib"
EXPECTED_MODEL_CONFIG = {
    "n_estimators": 200,
    "max_depth": 12,
    "min_samples_leaf": 2,
    "random_state": 42,
    "n_jobs": -1,
}


class ForecastUnavailable(RuntimeError):
    pass


def load_model():
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Trained model not found at {MODEL_PATH}. "
            "Run the training script first."
        )

    try:
        artifact = joblib.load(MODEL_PATH)
    except Exception as error:
        raise ForecastUnavailable(
            "The configured forecast artifact could not be loaded. "
            "Check its Python and scikit-learn compatibility."
        ) from error

    if not isinstance(artifact, dict) or "model" not in artifact:
        raise ForecastUnavailable("The forecast artifact has an invalid format.")
    if artifact.get("features") != FEATURE_COLUMNS:
        raise ForecastUnavailable(
            "The forecast artifact feature schema does not match the serving code."
        )

    model = artifact["model"]
    if model.__class__.__name__ != "RandomForestRegressor":
        raise ForecastUnavailable(
            "The forecast artifact is not the approved Random Forest model."
        )
    if getattr(model, "n_features_in_", len(FEATURE_COLUMNS)) != len(FEATURE_COLUMNS):
        raise ForecastUnavailable(
            "The forecast artifact feature count does not match the serving code."
        )
    feature_names = getattr(model, "feature_names_in_", None)
    if feature_names is not None and list(feature_names) != FEATURE_COLUMNS:
        raise ForecastUnavailable(
            "The estimator's learned feature order does not match the serving code."
        )
    metadata = artifact.get("metadata")
    if metadata is not None:
        if metadata.get("model_type") != "RandomForestRegressor":
            raise ForecastUnavailable("The artifact model identity is invalid.")
        if metadata.get("training_data_origin") != "SIMULATED":
            raise ForecastUnavailable(
                "The artifact training-data origin is missing or unsupported."
            )
        if metadata.get("training_config") != EXPECTED_MODEL_CONFIG:
            raise ForecastUnavailable(
                "The artifact training configuration does not match the approved model."
            )
        trained_version = metadata.get("scikit_learn_version")
        try:
            runtime_version = version("scikit-learn")
        except PackageNotFoundError as error:
            raise ForecastUnavailable("scikit-learn is not installed in this runtime.") from error
        if trained_version != runtime_version:
            raise ForecastUnavailable(
                "The artifact scikit-learn version does not match this runtime. "
                "Regenerate it with the established training pipeline."
            )
        trained_runtime = metadata.get("runtime_versions")
        expected_runtime = {"python": platform.python_version()}
        for package in ("joblib", "numpy", "pandas"):
            try:
                expected_runtime[package] = version(package)
            except PackageNotFoundError as error:
                raise ForecastUnavailable(
                    f"Required runtime package {package} is not installed."
                ) from error
        if trained_runtime != expected_runtime:
            raise ForecastUnavailable(
                "Artifact runtime versions do not match this environment. "
                "Regenerate it with the established training pipeline."
            )
    else:
        if not hasattr(model, "get_params"):
            raise ForecastUnavailable("The legacy artifact has no verifiable model configuration.")
        model_parameters = model.get_params(deep=False)
        if any(model_parameters.get(key) != value for key, value in EXPECTED_MODEL_CONFIG.items()):
            raise ForecastUnavailable(
                "The legacy artifact Random Forest configuration is not approved."
            )
    return model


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


def assess_actual_history(records):
    """Return structural issues without treating ACTUAL labels as provenance."""
    from collections import defaultdict
    from datetime import timedelta

    grouped = defaultdict(list)
    issues = []
    for record in records:
        try:
            quantity = int(record["demand_quantity"])
            date = pd.to_datetime(record["demand_date"]).date()
        except (KeyError, TypeError, ValueError, OverflowError):
            issues.append("A demand row has an invalid date or quantity.")
            continue
        if quantity < 0:
            issues.append("Negative demand quantities are not valid.")
            continue
        if record.get("data_origin") != "ACTUAL":
            issues.append("The selected history contains a non-ACTUAL row.")
            continue
        sku = str(record.get("sku") or "").strip()
        warehouse = str(record.get("warehouse") or "").strip()
        if not sku or not warehouse:
            issues.append("A demand row is missing SKU or warehouse identity.")
            continue
        grouped[(sku, warehouse)].append((date, quantity))

    if not records:
        issues.append("No ACTUAL demand-history records are available.")
    for identity, observations in grouped.items():
        observations.sort()
        dates = [item[0] for item in observations]
        if len(dates) != len(set(dates)):
            issues.append(f"Duplicate dates found for {identity[0]} at {identity[1]}.")
        if len(observations) < 14:
            issues.append(f"Fewer than 14 observations for {identity[0]} at {identity[1]}.")
        if any((right - left).days != 1 for left, right in zip(dates, dates[1:])):
            issues.append(f"Date gaps found for {identity[0]} at {identity[1]}.")
    return issues


def generate_seven_day_forecast(source="simulated"):
    if source == "actual":
        from app.database.repository import get_demand_history_by_origin

        try:
            actual_records = get_demand_history_by_origin("ACTUAL")
        except Exception as error:
            raise ForecastUnavailable(
                "Actual demand history is unavailable from the database."
            ) from error
        issues = assess_actual_history(actual_records)
        if issues:
            raise ForecastUnavailable("Actual forecast unavailable: " + " ".join(issues))
        raise ForecastUnavailable(
            "Actual forecast unavailable: ACTUAL labels have no verified source "
            "provenance in the current schema, and the approved Random Forest "
            "training pipeline is trained on simulated data."
        )
    if source != "simulated":
        raise ForecastUnavailable("Forecast source must be 'actual' or 'simulated'.")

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
            "data_source": "SIMULATED_GENERATOR",
            "forecast": predictions,
            "total_predicted_demand": sum(
                item["predicted_demand"] for item in predictions
            ),
        })

    return {
        "forecast_horizon_days": 7,
        "products_forecasted": len(results),
        "data_origin": "SIMULATED",
        "data_source": "SIMULATED_GENERATOR",
        "results": results,
    }
