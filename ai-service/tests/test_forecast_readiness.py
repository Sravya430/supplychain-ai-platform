import unittest
from unittest.mock import patch

import pandas as pd

from app.forecast import get_demand_forecast
from app.api.health import forecast_readiness
from app.ml.demand_features import FEATURE_COLUMNS
from app.ml.forecast_service import (
    EXPECTED_MODEL_CONFIG,
    ForecastUnavailable,
    assess_actual_history,
    generate_seven_day_forecast,
    load_model,
)


class FakeArtifactPath:
    def __init__(self, exists=True):
        self.present = exists

    def exists(self):
        return self.present

    def __str__(self):
        return "test-demand-forecast.joblib"


def approved_model():
    model_type = type(
        "RandomForestRegressor",
        (),
        {
            "n_features_in_": len(FEATURE_COLUMNS),
            "get_params": lambda self, deep=False: dict(EXPECTED_MODEL_CONFIG),
        },
    )
    return model_type()


class ForecastReadinessTests(unittest.TestCase):
    def test_missing_artifact_has_actionable_error(self):
        with patch("app.ml.forecast_service.MODEL_PATH", FakeArtifactPath(False)):
            with self.assertRaisesRegex(
                FileNotFoundError, "Run the training script"
            ) as error:
                load_model()
        self.assertNotIn("test-demand-forecast.joblib", str(error.exception))

    def test_artifact_schema_and_random_forest_are_checked(self):
        artifact = {"model": approved_model(), "features": FEATURE_COLUMNS}
        with patch("app.ml.forecast_service.MODEL_PATH", FakeArtifactPath()):
            with patch("app.ml.forecast_service.joblib.load", return_value=artifact):
                self.assertIs(type(load_model()), type(artifact["model"]))

        artifact["features"] = list(reversed(FEATURE_COLUMNS))
        with patch("app.ml.forecast_service.MODEL_PATH", FakeArtifactPath()):
            with patch("app.ml.forecast_service.joblib.load", return_value=artifact):
                with self.assertRaisesRegex(ForecastUnavailable, "feature schema"):
                    load_model()

    def test_unreadable_artifact_is_reported_as_unavailable(self):
        with patch("app.ml.forecast_service.MODEL_PATH", FakeArtifactPath()):
            with patch("app.ml.forecast_service.joblib.load", side_effect=OSError("bad pickle")):
                with self.assertRaisesRegex(ForecastUnavailable, "could not be loaded"):
                    load_model()

    def test_simulated_forecast_keeps_seven_days_and_identity(self):
        dates = pd.date_range("2026-01-01", periods=21)
        history = pd.DataFrame({
            "date": dates,
            "sku": "SKU-T1",
            "product_name": "Test product",
            "category": "Test",
            "warehouse": "Warehouse A",
            "demand_quantity": [3] * len(dates),
            "data_origin": "SIMULATED",
        })

        class PredictModel:
            def predict(self, _features):
                return [4]

        with patch("app.ml.forecast_service.load_model", return_value=PredictModel()):
            with patch("app.ml.forecast_service.generate_demand_data", return_value=history):
                result = generate_seven_day_forecast("simulated")

        product = result["results"][0]
        self.assertEqual(result["forecast_horizon_days"], 7)
        self.assertEqual(product["sku"], "SKU-T1")
        self.assertEqual(product["warehouse"], "Warehouse A")
        self.assertEqual(product["data_origin"], "SIMULATED")
        self.assertEqual(product["data_source"], "SIMULATED_GENERATOR")
        self.assertEqual(len(product["forecast"]), 7)

    def test_actual_history_assessment_flags_invalid_and_gapped_rows(self):
        dates = pd.date_range("2026-01-01", periods=15).delete(4)
        records = [
            {
                "sku": "SKU-T1",
                "warehouse": "Warehouse A",
                "demand_date": date.date(),
                "demand_quantity": 2,
                "data_origin": "ACTUAL",
            }
            for date in dates
        ]
        issues = assess_actual_history(records)
        self.assertTrue(any("Date gaps" in issue for issue in issues))
        records[0]["demand_quantity"] = -1
        self.assertTrue(any("Negative" in issue for issue in assess_actual_history(records)))

    def test_actual_path_never_falls_back_to_simulation(self):
        with patch(
            "app.database.repository.get_demand_history_by_origin", return_value=[]
        ):
            with self.assertRaisesRegex(ForecastUnavailable, "No ACTUAL"):
                generate_seven_day_forecast("actual")

        with patch(
            "app.database.repository.get_demand_history_by_origin",
            return_value=[{"sku": "SKU-T1", "warehouse": "A", "demand_date": "2026-01-01", "demand_quantity": 1, "data_origin": "ACTUAL"}],
        ):
            with self.assertRaisesRegex(ForecastUnavailable, "Fewer than 14"):
                generate_seven_day_forecast("actual")

        dates = pd.date_range("2026-01-01", periods=14)
        valid_series = [
            {
                "sku": "SKU-T1",
                "warehouse": "Warehouse A",
                "demand_date": date.date(),
                "demand_quantity": 2,
                "data_origin": "ACTUAL",
            }
            for date in dates
        ]
        with patch(
            "app.database.repository.get_demand_history_by_origin",
            return_value=valid_series,
        ):
            with self.assertRaisesRegex(ForecastUnavailable, "no verified source provenance"):
                generate_seven_day_forecast("actual")

    def test_route_defaults_to_actual_and_returns_503_without_history(self):
        with patch(
            "app.database.repository.get_demand_history_by_origin", return_value=[]
        ):
            from fastapi import HTTPException

            with self.assertRaises(HTTPException) as raised:
                get_demand_forecast("actual")
        self.assertEqual(raised.exception.status_code, 503)
        self.assertIn("No ACTUAL", raised.exception.detail)

    def test_readiness_distinguishes_service_artifact_and_actual_history(self):
        with patch("app.api.health.MODEL_PATH", FakeArtifactPath(False)):
            with patch("app.api.health.get_demand_history_origin_counts", return_value=[]):
                readiness = forecast_readiness()
        self.assertEqual(readiness["service"], "UP")
        self.assertEqual(readiness["database"], "UP")
        self.assertFalse(readiness["modelArtifactAvailable"])
        self.assertFalse(readiness["modelArtifactLoadable"])
        self.assertFalse(readiness["demoForecastOperational"])
        self.assertEqual(readiness["actualDemandLabeledRecords"], 0)
        self.assertFalse(readiness["actualDemandSourceVerified"])
        self.assertFalse(readiness["actualForecastOperational"])


if __name__ == "__main__":
    unittest.main()
