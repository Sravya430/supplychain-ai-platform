
from pathlib import Path
import platform
import pandas as pd
import joblib
import numpy as np
import sklearn

from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error

from app.ml.demand_features import create_features, FEATURE_COLUMNS


BASE_DIR = Path(__file__).resolve().parents[2]
ARTIFACT_DIR = BASE_DIR / "artifacts"

RANDOM_FOREST_PARAMS = {
    "n_estimators": 200,
    "max_depth": 12,
    "min_samples_leaf": 2,
    "random_state": 42,
    "n_jobs": -1,
}


def build_random_forest():
    return RandomForestRegressor(**RANDOM_FOREST_PARAMS)


def train_model(data):
    origins = set(data.get("data_origin", pd.Series(dtype=str)).dropna().unique())
    if origins != {"SIMULATED"}:
        raise ValueError(
            "The established Random Forest pipeline only accepts explicitly "
            "SIMULATED training data."
        )

    featured_data = create_features(data)

    # Chronological split: reserve the last 30 days for testing.
    split_date = (
        featured_data["date"].max() - pd.Timedelta(days=29)
    )

    train = featured_data[featured_data["date"] < split_date]
    test = featured_data[featured_data["date"] >= split_date]

    if train.empty or test.empty:
        raise ValueError("Insufficient data for training and testing.")

    X_train = train[FEATURE_COLUMNS]
    y_train = train["demand_quantity"]

    X_test = test[FEATURE_COLUMNS]
    y_test = test["demand_quantity"]

    model = build_random_forest()

    model.fit(X_train, y_train)

    predictions = model.predict(X_test)

    mae = mean_absolute_error(y_test, predictions)
    rmse = np.sqrt(mean_squared_error(y_test, predictions))

    # Baseline: assume demand equals demand from seven days ago.
    baseline_predictions = test["lag_7"]

    baseline_mae = mean_absolute_error(
        y_test,
        baseline_predictions,
    )

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)

    model_path = ARTIFACT_DIR / "demand_forecast.joblib"

    joblib.dump(
        {
            "model": model,
            "features": FEATURE_COLUMNS,
            "metadata": {
                "model_type": "RandomForestRegressor",
                "training_data_origin": "SIMULATED",
                "training_data_source": "generate_demand_data",
                "training_config": {
                    "n_estimators": 200,
                    "max_depth": 12,
                    "min_samples_leaf": 2,
                    "random_state": 42,
                    "n_jobs": -1,
                },
                "scikit_learn_version": sklearn.__version__,
                "runtime_versions": {
                    "python": platform.python_version(),
                    "joblib": joblib.__version__,
                    "numpy": np.__version__,
                    "pandas": pd.__version__,
                },
            },
        },
        model_path,
    )

    return {
        "training_records": len(train),
        "testing_records": len(test),
        "mae": round(float(mae), 3),
        "rmse": round(float(rmse), 3),
        "baseline_mae": round(float(baseline_mae), 3),
        "model_path": str(model_path),
    }
