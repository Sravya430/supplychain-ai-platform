from datetime import date, timedelta

import pandas as pd
import pytest

from app.ml import forecast_service
from app.ml.demand_features import FEATURE_COLUMNS, create_features
from app.ml.demand_forecasting import build_random_forest


def make_history(days=30):
    start = date(2025, 1, 1)
    return pd.DataFrame(
        {
            "date": [start + timedelta(days=index) for index in range(days)],
            "sku": ["SKU-TEST"] * days,
            "warehouse": ["Warehouse-1"] * days,
            "demand_quantity": list(range(1, days + 1)),
        }
    )


def test_features_use_prior_observations_and_expected_order():
    featured = create_features(make_history())

    assert FEATURE_COLUMNS == [
        "lag_1", "lag_7", "lag_14", "rolling_mean_7",
        "rolling_mean_14", "day_of_week", "month",
    ]
    assert featured.loc[0, "demand_quantity"] == 15
    assert featured.loc[0, "lag_1"] == 14
    assert featured.loc[0, "lag_7"] == 8
    assert featured.loc[0, "lag_14"] == 1


class ConstantModel:
    def predict(self, frame):
        assert list(frame.columns) == FEATURE_COLUMNS
        return [3.4]


def test_forecast_product_returns_seven_valid_days():
    forecast = forecast_service.forecast_product(
        ConstantModel(), make_history(), days=7
    )

    assert len(forecast) == 7
    assert [item["day"] for item in forecast] == list(range(1, 8))
    assert all(item["predicted_demand"] == 3 for item in forecast)
    assert forecast[0]["date"] == "2025-01-31"
    assert forecast[-1]["date"] == "2025-02-06"


def test_load_model_rejects_missing_artifact(monkeypatch, tmp_path):
    monkeypatch.setattr(forecast_service, "MODEL_PATH", tmp_path / "absent.joblib")

    with pytest.raises(FileNotFoundError, match="Run the training script"):
        forecast_service.load_model()


@pytest.mark.parametrize(
    "features",
    [None, list(reversed(FEATURE_COLUMNS)), FEATURE_COLUMNS[:-1]],
)
def test_load_model_rejects_incompatible_feature_metadata(
    monkeypatch, tmp_path, features
):
    artifact_path = tmp_path / "model.joblib"
    artifact_path.touch()
    monkeypatch.setattr(forecast_service, "MODEL_PATH", artifact_path)
    monkeypatch.setattr(
        forecast_service.joblib,
        "load",
        lambda _path: {"model": object(), "features": features},
    )

    with pytest.raises(
        forecast_service.ForecastUnavailable,
        match="feature schema",
    ):
        forecast_service.load_model()


def test_load_model_accepts_matching_feature_metadata(monkeypatch, tmp_path):
    model = build_random_forest()
    artifact_path = tmp_path / "model.joblib"
    artifact_path.touch()
    monkeypatch.setattr(forecast_service, "MODEL_PATH", artifact_path)
    monkeypatch.setattr(
        forecast_service.joblib,
        "load",
        lambda _path: {"model": model, "features": FEATURE_COLUMNS.copy()},
    )

    assert forecast_service.load_model() is model
