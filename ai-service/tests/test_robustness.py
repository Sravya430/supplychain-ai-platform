from datetime import date, timedelta

import pandas as pd
import pytest

from app.ml.demand_forecasting import RANDOM_FOREST_PARAMS
from app.ml.evaluation import evaluate_rolling_origins
from app.ml.experimental_models import (
    build_extra_trees,
    build_gradient_boosting,
    experimental_model_factories_for_seed,
)
from app.ml.robustness import summarize_seed_metrics
from app.scripts.evaluate_demand_robustness import run_seed_sensitivity


def make_history(days=22):
    start = date(2025, 1, 1)
    return pd.DataFrame([
        {
            "date": start + timedelta(days=index),
            "sku": "SKU-ROBUST",
            "warehouse": "Warehouse-1",
            "demand_quantity": 5 + index % 7,
        }
        for index in range(days)
    ])


def test_seed_metric_aggregation_reports_population_statistics():
    summary = summarize_seed_metrics({
        7: {
            "mae": 1.0,
            "rmse": 2.0,
            "mape_percent": 10.0,
            "wape_percent": 20.0,
        },
        21: {
            "mae": 3.0,
            "rmse": 4.0,
            "mape_percent": 30.0,
            "wape_percent": 40.0,
        },
    })

    assert summary["mae"] == {
        "mean": 2.0,
        "std": 1.0,
        "min": 1.0,
        "max": 3.0,
        "count": 2,
        "best_seed": 7,
        "worst_seed": 21,
    }
    assert summary["rmse"]["mean"] == 3.0
    assert summary["mape_percent"]["mean"] == 20.0
    assert summary["wape_percent"]["mean"] == 30.0


def test_seed_sensitivity_preserves_reference_and_aligns_windows():
    data = make_history()
    options = {
        "min_history_days": 15,
        "horizon_days": 7,
        "step_days": 7,
    }
    seed_runs, elapsed = run_seed_sensitivity(
        data,
        seeds=(7, 21),
        **options,
    )
    repeat_seed_7 = evaluate_rolling_origins(
        data,
        model_factories=experimental_model_factories_for_seed(7),
        **options,
    )
    baseline = evaluate_rolling_origins(data, **options)

    assert elapsed >= 0
    assert seed_runs[7]["prediction_records"] == repeat_seed_7[
        "prediction_records"
    ]
    assert seed_runs[7]["evaluation"]["forecast_origins"] == (
        seed_runs[21]["evaluation"]["forecast_origins"]
    )
    key = lambda record: (
        record["origin"],
        record["target_date"],
        record["sku"],
        record["warehouse"],
        record["horizon_day"],
    )
    seed_7_records = {key(record): record for record in seed_runs[7]["prediction_records"]}
    seed_21_records = {key(record): record for record in seed_runs[21]["prediction_records"]}
    assert seed_7_records.keys() == seed_21_records.keys()

    for record_key, record in seed_7_records.items():
        other_seed_record = seed_21_records[record_key]
        assert record["actual"] == other_seed_record["actual"]
        for model_name in ("random_forest", "naive", "moving_average_7", "seasonal_naive_7"):
            assert record["forecasts"][model_name] == (
                other_seed_record["forecasts"][model_name]
            )

    assert seed_runs[7]["metrics"]["overall"]["random_forest"] == (
        baseline["metrics"]["overall"]["random_forest"]
    )
    for baseline_name in ("naive", "moving_average_7", "seasonal_naive_7"):
        assert seed_runs[7]["metrics"]["overall"][baseline_name] == (
            baseline["metrics"]["overall"][baseline_name]
        )

    for seed in (7, 21):
        assert build_extra_trees(random_seed=seed).get_params()["random_state"] == seed
        assert build_gradient_boosting(
            random_seed=seed
        ).get_params()["random_state"] == seed
    assert RANDOM_FOREST_PARAMS["random_state"] == 42


def test_seed_runner_rejects_duplicate_or_invalid_seeds():
    with pytest.raises(ValueError, match="unique"):
        run_seed_sensitivity(make_history(), seeds=(7, 7))
    with pytest.raises(ValueError, match="nonnegative integer"):
        run_seed_sensitivity(make_history(), seeds=(-1,))
