from datetime import date, timedelta

import pandas as pd
import pytest

from app.ml.demand_forecasting import RANDOM_FOREST_PARAMS
from app.ml.evaluation import evaluate_rolling_origins
from app.ml.experimental_models import build_extra_trees
from app.scripts.tune_extra_trees import (
    TUNING_CONFIGS,
    _comparison_to_control,
    _configuration_results,
    _model_breakdown,
    _protected_report_paths,
    _validate_configurations,
    _validate_output_path,
    run_tuning_experiment,
)


def make_history(days=29):
    start = date(2025, 1, 1)
    return pd.DataFrame([
        {
            "date": start + timedelta(days=index),
            "sku": "SKU-TUNING",
            "warehouse": "Warehouse-1",
            "demand_quantity": 5 + index % 7,
        }
        for index in range(days)
    ])


def small_configurations():
    return _validate_configurations(TUNING_CONFIGS[:2])


def test_predefined_search_is_bounded_and_includes_control():
    configurations = _validate_configurations(TUNING_CONFIGS)

    assert len(configurations) == 10
    assert configurations[0]["name"] == "control_200_12_2_1"
    assert configurations[0]["parameters"] == {
        "n_estimators": 200,
        "max_depth": 12,
        "min_samples_leaf": 2,
        "max_features": 1.0,
    }
    assert len(configurations) < 3 * 3 * 3 * 2


def test_existing_evaluation_reports_cannot_be_tuning_output_targets(tmp_path):
    for protected_path in _protected_report_paths():
        with pytest.raises(ValueError, match="protected"):
            _validate_output_path(protected_path)

    output = _validate_output_path(tmp_path / "tuning.json")
    assert output == (tmp_path / "tuning.json").resolve()


def test_tuning_aligns_origins_repeats_seed_and_preserves_reference_metrics():
    data = make_history()
    options = {
        "min_history_days": 15,
        "horizon_days": 7,
        "step_days": 7,
    }
    seed_runs, size_records, elapsed = run_tuning_experiment(
        data,
        configurations=small_configurations(),
        seeds=(7, 42),
        **options,
    )
    repeated, _, _ = run_tuning_experiment(
        data,
        configurations=small_configurations(),
        seeds=(42,),
        **options,
    )
    reference = evaluate_rolling_origins(data, **options)

    assert elapsed >= 0
    assert seed_runs[7]["evaluation"]["forecast_origins"] == (
        seed_runs[42]["evaluation"]["forecast_origins"]
    )
    assert len(seed_runs[7]["evaluation"]["forecast_origins"]) == 2
    assert seed_runs[42]["prediction_records"] == repeated[42][
        "prediction_records"
    ]

    key = lambda record: (
        record["origin"],
        record["target_date"],
        record["sku"],
        record["warehouse"],
        record["horizon_day"],
    )
    records_7 = {
        key(record): record
        for record in seed_runs[7]["prediction_records"]
    }
    records_42 = {
        key(record): record
        for record in seed_runs[42]["prediction_records"]
    }
    assert records_7.keys() == records_42.keys()

    for record_key, record in records_7.items():
        other_seed = records_42[record_key]
        assert record["actual"] == other_seed["actual"]
        for model_name in (
            "random_forest",
            "naive",
            "moving_average_7",
            "seasonal_naive_7",
        ):
            assert record["forecasts"][model_name] == (
                other_seed["forecasts"][model_name]
            )

    for seed, evaluation in seed_runs.items():
        for model_name in (
            "random_forest",
            "naive",
            "moving_average_7",
            "seasonal_naive_7",
        ):
            assert evaluation["metrics"]["overall"][model_name] == (
                reference["metrics"]["overall"][model_name]
            )

    assert len(size_records["control_200_12_2_1"][42]) == 2
    assert seed_runs[42]["metrics"]["overall"][
        "control_200_12_2_1"
    ] == _model_breakdown(
        repeated[42],
        "control_200_12_2_1",
    )["overall"]

    control_result = _configuration_results(
        seed_runs,
        small_configurations()[0],
        size_records["control_200_12_2_1"],
    )
    expected_mean = sum(
        evaluation["metrics"]["overall"]["control_200_12_2_1"]["mae"]
        for evaluation in seed_runs.values()
    ) / len(seed_runs)
    assert control_result["overall_across_seeds"]["mae"]["mean"] == pytest.approx(
        expected_mean
    )
    assert control_result["parameters_by_seed"]["7"] == {
        "n_estimators": 200,
        "max_depth": 12,
        "min_samples_leaf": 2,
        "max_features": 1.0,
        "random_state": 7,
        "n_jobs": -1,
    }
    comparison = _comparison_to_control(
        seed_runs,
        "control_200_12_2_1",
        "control_200_12_2_1",
    )
    assert comparison["origin_comparison"]["wins"] == 0
    assert comparison["origin_comparison"]["ties"] == 2
    assert comparison["origin_comparison"]["losses"] == 0


def test_hyperparameter_factory_records_parameters_and_seed():
    parameters = {
        "n_estimators": 100,
        "max_depth": 8,
        "min_samples_leaf": 4,
        "max_features": 0.8,
    }
    model = build_extra_trees(random_seed=84, parameters=parameters)
    model_parameters = model.get_params()

    for name, value in parameters.items():
        assert model_parameters[name] == value
    assert model_parameters["random_state"] == 84
    assert model_parameters["n_jobs"] == -1
    assert RANDOM_FOREST_PARAMS["random_state"] == 42


def test_future_actuals_do_not_change_first_origin_predictions():
    data = make_history()
    changed_data = data.copy()
    first_origin = date(2025, 1, 15)
    changed_data.loc[
        changed_data["date"] > first_origin,
        "demand_quantity",
    ] += 100

    options = {
        "configurations": small_configurations()[:1],
        "seeds": (42,),
        "min_history_days": 15,
        "horizon_days": 7,
        "step_days": 7,
    }
    original, _, _ = run_tuning_experiment(data, **options)
    changed, _, _ = run_tuning_experiment(changed_data, **options)

    original_first_origin = [
        record
        for record in original[42]["prediction_records"]
        if record["origin"] == first_origin.isoformat()
    ]
    changed_first_origin = [
        record
        for record in changed[42]["prediction_records"]
        if record["origin"] == first_origin.isoformat()
    ]
    assert len(original_first_origin) == len(changed_first_origin)
    for original_record, changed_record in zip(
        original_first_origin,
        changed_first_origin,
        strict=True,
    ):
        assert original_record["target_date"] == changed_record["target_date"]
        assert original_record["forecasts"] == changed_record["forecasts"]
