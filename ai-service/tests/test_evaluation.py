from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest
from sklearn.ensemble import RandomForestRegressor

from app.scripts import evaluate_demand_model
from app.ml.demand_features import (
    FEATURE_COLUMNS,
    create_features,
    validate_demand_data,
)
from app.ml.demand_forecasting import RANDOM_FOREST_PARAMS, build_random_forest
from app.ml.evaluation import (
    MODEL_NAMES,
    calculate_metrics,
    evaluate_rolling_origins,
    moving_average_forecast,
    naive_forecast,
    rolling_origin_dates,
    seasonal_naive_forecast,
)
from app.ml.experimental_models import (
    EXPERIMENTAL_MODEL_CONFIGS,
    EXPERIMENTAL_MODEL_FACTORIES,
)
from app.ml.forecast_service import forecast_product


def make_panel(days=100):
    start = date(2025, 1, 1)
    rows = []
    for warehouse, base_demand in (("North", 3), ("South", 20)):
        for day_index in range(days):
            rows.append({
                "date": start + timedelta(days=day_index),
                "sku": "SKU-SHARED",
                "warehouse": warehouse,
                "demand_quantity": (
                    base_demand
                    + (day_index % 7) * 2
                    + day_index // 30
                ),
                "data_origin": "SIMULATED",
            })
    return pd.DataFrame(rows)


def small_forest():
    return RandomForestRegressor(
        n_estimators=5,
        max_depth=3,
        random_state=42,
        n_jobs=1,
    )


def test_rolling_origins_are_chronological_and_leave_full_horizons():
    data = make_panel(days=100)

    origins = rolling_origin_dates(
        data,
        min_history_days=30,
        horizon_days=7,
        step_days=7,
    )

    assert [origin.date().isoformat() for origin in origins] == [
        "2025-01-30",
        "2025-02-06",
        "2025-02-13",
        "2025-02-20",
        "2025-02-27",
        "2025-03-06",
        "2025-03-13",
        "2025-03-20",
        "2025-03-27",
        "2025-04-03",
    ]


def test_evaluation_predictions_do_not_depend_on_future_actuals():
    data = make_panel(days=100)
    origins = rolling_origin_dates(
        data,
        min_history_days=45,
        horizon_days=7,
        step_days=7,
    )
    first_origin = origins[0]
    changed_future = data.copy()
    future_rows = changed_future["date"] > first_origin.date()
    changed_future.loc[future_rows, "demand_quantity"] += 500

    original_result = evaluate_rolling_origins(
        data,
        min_history_days=45,
        horizon_days=7,
        step_days=7,
        model_factory=small_forest,
        model_factories={"test_candidate": small_forest},
    )
    changed_result = evaluate_rolling_origins(
        changed_future,
        min_history_days=45,
        horizon_days=7,
        step_days=7,
        model_factory=small_forest,
        model_factories={"test_candidate": small_forest},
    )

    original_first_fold = [
        record for record in original_result["prediction_records"]
        if record["origin"] == first_origin.date().isoformat()
    ]
    changed_first_fold = [
        record for record in changed_result["prediction_records"]
        if record["origin"] == first_origin.date().isoformat()
    ]

    assert [record["forecasts"] for record in original_first_fold] == [
        record["forecasts"] for record in changed_first_fold
    ]
    assert original_result["evaluation"]["forecast_origins"] == [
        record["origin"]
        for record in original_result["prediction_records"]
        if record["sku"] == "SKU-SHARED"
        and record["warehouse"] == "North"
        and record["horizon_day"] == 1
    ]


def test_baselines_use_only_the_origin_history():
    history = [1, 2, 3, 4, 5, 6, 7]

    assert naive_forecast(history, horizon_days=3) == [7.0, 7.0, 7.0]
    assert moving_average_forecast(history, horizon_days=3) == [4.0, 4.0, 4.0]
    assert seasonal_naive_forecast(history, horizon_days=9) == [
        1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 1.0, 2.0,
    ]
    with pytest.raises(ValueError, match="requires at least 7"):
        seasonal_naive_forecast([1, 2, 3], horizon_days=7)


def test_metrics_handle_zero_actuals_without_undefined_values():
    metrics = calculate_metrics(
        actual=[0, 2, 4],
        predicted=[1, 1, 6],
    )

    assert metrics["mae"] == pytest.approx(4 / 3)
    assert metrics["rmse"] == pytest.approx(np.sqrt(2))
    assert metrics["mape_percent"] == pytest.approx(50)
    assert metrics["wape_percent"] == pytest.approx(200 / 3)
    assert metrics["mape_nonzero_actuals"] == 2
    assert metrics["zero_actuals"] == 1

    all_zero_metrics = calculate_metrics(
        actual=[0, 0],
        predicted=[1, 3],
    )
    assert all_zero_metrics["mape_percent"] is None
    assert all_zero_metrics["wape_percent"] is None


def test_features_are_isolated_by_sku_and_warehouse():
    data = make_panel(days=20)

    features = create_features(data)
    target_date = pd.Timestamp("2025-01-16")
    north = features.loc[
        (features["warehouse"] == "North")
        & (features["date"] == target_date)
    ].iloc[0]
    south = features.loc[
        (features["warehouse"] == "South")
        & (features["date"] == target_date)
    ].iloc[0]

    assert north["lag_1"] == 3 + (14 % 7) * 2
    assert south["lag_1"] == 20 + (14 % 7) * 2
    assert list(features[FEATURE_COLUMNS].columns) == FEATURE_COLUMNS


def test_rolling_features_exclude_target_and_future_demand():
    data = make_panel(days=20)
    target_date = pd.Timestamp("2025-01-16")
    target = data["date"] >= target_date.date()
    changed = data.copy()
    changed.loc[target, "demand_quantity"] += 500

    original_features = create_features(data)
    changed_features = create_features(changed)
    original_north = original_features.loc[
        (original_features["warehouse"] == "North")
        & (original_features["date"] == target_date)
    ].iloc[0]
    changed_north = changed_features.loc[
        (changed_features["warehouse"] == "North")
        & (changed_features["date"] == target_date)
    ].iloc[0]

    expected_previous_values = [
        3 + (index % 7) * 2
        for index in range(1, 15)
    ]
    assert original_north["rolling_mean_7"] == pytest.approx(
        np.mean(expected_previous_values[-7:])
    )
    assert original_north["rolling_mean_14"] == pytest.approx(
        np.mean(expected_previous_values)
    )
    assert original_north[FEATURE_COLUMNS].tolist() == (
        changed_north[FEATURE_COLUMNS].tolist()
    )


def test_forecast_rejects_mixed_sku_warehouse_histories():
    from app.ml.forecast_service import forecast_product

    with pytest.raises(ValueError, match="exactly one SKU/warehouse"):
        forecast_product(
            small_forest(),
            make_panel(days=20),
            days=7,
        )


@pytest.mark.parametrize(
    ("mutate", "message"),
    [
        (lambda frame: frame.drop(columns="warehouse"), "missing required columns"),
        (
            lambda frame: frame.assign(date="not-a-date"),
            "invalid date",
        ),
        (
            lambda frame: pd.concat([frame, frame.iloc[[0]]], ignore_index=True),
            "duplicate SKU/warehouse/date",
        ),
        (
            lambda frame: frame.assign(demand_quantity=np.nan),
            "missing required values",
        ),
        (
            lambda frame: frame.assign(demand_quantity=-1),
            "cannot be negative",
        ),
    ],
)
def test_invalid_input_is_rejected(mutate, message):
    with pytest.raises(ValueError, match=message):
        validate_demand_data(mutate(make_panel(days=20)))


def test_evaluation_is_deterministic_and_compares_models_on_same_origins():
    data = make_panel(days=100)
    parameters = {
        "min_history_days": 45,
        "horizon_days": 7,
        "step_days": 7,
        "model_factory": small_forest,
    }

    first = evaluate_rolling_origins(data, **parameters)
    second = evaluate_rolling_origins(data, **parameters)

    assert first["evaluation"]["forecast_origins"] == second["evaluation"]["forecast_origins"]
    assert first["prediction_records"] == second["prediction_records"]
    assert set(first["prediction_records"][0]["forecasts"]) == set(MODEL_NAMES)
    assert len(first["metrics"]["per_horizon_day"]) == 7
    horizon_metrics = first["metrics"]["per_horizon_day"]
    assert all(type(item["horizon_day"]) is int for item in horizon_metrics)
    assert [item["horizon_day"] for item in horizon_metrics] == list(range(1, 8))
    for horizon_entry in horizon_metrics:
        horizon_records = [
            record
            for record in first["prediction_records"]
            if record["horizon_day"] == horizon_entry["horizon_day"]
        ]
        for model_name in MODEL_NAMES:
            assert horizon_entry["metrics"][model_name] == calculate_metrics(
                [record["actual"] for record in horizon_records],
                [
                    record["forecasts"][model_name]
                    for record in horizon_records
                ],
            )
    assert {
        record["horizon_day"]
        for record in first["prediction_records"]
    } == set(range(1, 8))
    assert first["metrics"]["overall"]["random_forest"]["samples"] == (
        len(first["prediction_records"])
    )


def test_missing_git_metadata_is_reported_as_unavailable(monkeypatch):
    def git_unavailable(*_args, **_kwargs):
        raise FileNotFoundError("git executable unavailable")

    monkeypatch.setattr(evaluate_demand_model.subprocess, "run", git_unavailable)

    assert evaluate_demand_model.get_git_revision() is None
    assert evaluate_demand_model.get_git_worktree_dirty() is None


def test_production_random_forest_configuration_is_unchanged():
    expected = {
        "n_estimators": 200,
        "max_depth": 12,
        "min_samples_leaf": 2,
        "random_state": 42,
        "n_jobs": -1,
    }

    assert RANDOM_FOREST_PARAMS == expected
    model = build_random_forest()
    assert {
        name: model.get_params()[name]
        for name in expected
    } == expected


def test_experimental_candidates_fit_recurse_and_share_evaluation_windows():
    data = make_panel(days=32)
    options = {
        "min_history_days": 15,
        "horizon_days": 7,
        "step_days": 7,
    }
    baseline_result = evaluate_rolling_origins(data, **options)
    first = evaluate_rolling_origins(
        data,
        **options,
        model_factories=EXPERIMENTAL_MODEL_FACTORIES,
    )
    second = evaluate_rolling_origins(
        data,
        **options,
        model_factories=EXPERIMENTAL_MODEL_FACTORIES,
    )

    expected_names = set(MODEL_NAMES) | set(EXPERIMENTAL_MODEL_FACTORIES)
    assert first["prediction_records"] == second["prediction_records"]
    assert first["metrics"] == second["metrics"]
    assert set(first["metrics"]["overall"]) == expected_names
    assert first["evaluation"]["forecast_origins"] == (
        baseline_result["evaluation"]["forecast_origins"]
    )

    training = create_features(data)
    for model_name, factory in EXPERIMENTAL_MODEL_FACTORIES.items():
        estimator = factory()
        estimator.fit(
            training[FEATURE_COLUMNS],
            training["demand_quantity"],
        )
        assert list(estimator.feature_names_in_) == FEATURE_COLUMNS
        history = data.loc[data["warehouse"] == "North"]
        forecast = forecast_product(estimator, history, days=7)
        assert len(forecast) == 7
        assert [item["day"] for item in forecast] == list(range(1, 8))
        assert estimator.get_params()["random_state"] == (
            EXPERIMENTAL_MODEL_CONFIGS[model_name]["random_seed"]
        )

    origins = first["evaluation"]["forecast_origins"]
    assert [
        item["origin"] for item in first["metrics"]["per_origin"]
    ] == origins
    assert set(first["model_training_times"]) == {
        "random_forest",
        *EXPERIMENTAL_MODEL_FACTORIES,
    }
    for model_times in first["model_training_times"].values():
        assert [item["origin"] for item in model_times["per_origin"]] == origins
        assert model_times["total_seconds"] >= 0

    for model_name in (
        "naive",
        "moving_average_7",
        "seasonal_naive_7",
    ):
        assert first["metrics"]["overall"][model_name] == (
            baseline_result["metrics"]["overall"][model_name]
        )
        assert [
            record["forecasts"][model_name]
            for record in first["prediction_records"]
        ] == [
            record["forecasts"][model_name]
            for record in baseline_result["prediction_records"]
        ]

    for origin in origins:
        origin_records = [
            record
            for record in first["prediction_records"]
            if record["origin"] == origin
        ]
        assert {
            record["target_date"]
            for record in origin_records
        } == {
            record["target_date"]
            for record in baseline_result["prediction_records"]
            if record["origin"] == origin
        }
        assert all(
            set(record["forecasts"]) == expected_names
            for record in origin_records
        )


@pytest.mark.parametrize(
    ("model_factories", "error"),
    [
        ({"random_forest": small_forest}, ValueError),
        ({"naive": small_forest}, ValueError),
        ({"candidate": None}, TypeError),
    ],
)
def test_additional_factories_cannot_replace_benchmarks_or_be_invalid(
    model_factories,
    error,
):
    with pytest.raises(error):
        evaluate_rolling_origins(
            make_panel(days=32),
            min_history_days=15,
            model_factories=model_factories,
        )


def test_forecast_recursion_feeds_predictions_into_next_day():

    class IncrementLastDemandModel:
        def predict(self, features):
            return [features.iloc[0]["lag_1"] + 1]

    forecast = forecast_product(
        IncrementLastDemandModel(),
        make_panel(days=20).query("warehouse == 'North'"),
        days=7,
    )

    expected_start = 3 + (19 % 7) * 2 + 1
    assert [item["predicted_demand"] for item in forecast] == list(
        range(expected_start, expected_start + 7)
    )
