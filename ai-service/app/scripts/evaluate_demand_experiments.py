import argparse
import json
import platform
from datetime import date
from pathlib import Path

import numpy
import pandas
import sklearn

from app.ml.demand_data import generate_demand_data
from app.ml.demand_features import FEATURE_COLUMNS
from app.ml.demand_forecasting import RANDOM_FOREST_PARAMS
from app.ml.evaluation import evaluate_rolling_origins
from app.ml.experimental_models import (
    EXPERIMENTAL_MODEL_CONFIGS,
    EXPERIMENTAL_MODEL_FACTORIES,
)
from app.scripts.evaluate_demand_model import (
    get_git_revision,
    get_git_worktree_dirty,
)


BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_REPORT_PATH = (
    BASE_DIR / "reports" / "demand_forecast_experiment_comparison.json"
)
DEFAULT_END_DATE = date(2025, 12, 31)
BASELINE_DEFINITIONS = {
    "naive": "Repeat the last observed demand for every horizon day.",
    "moving_average_7": (
        "Repeat the mean of the seven most recent observed values."
    ),
    "seasonal_naive_7": (
        "Repeat the previous seven observed daily values by weekday."
    ),
}


def parse_arguments():
    parser = argparse.ArgumentParser(
        description=(
            "Compare experimental tree regressors with the current "
            "Random Forest and demand baselines."
        )
    )
    parser.add_argument("--history-days", type=int, default=180)
    parser.add_argument("--end-date", type=date.fromisoformat, default=DEFAULT_END_DATE)
    parser.add_argument("--min-history-days", type=int, default=90)
    parser.add_argument("--horizon-days", type=int, default=7)
    parser.add_argument("--step-days", type=int, default=7)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT_PATH)
    return parser.parse_args()


def _training_time_report(measured_times):
    report = {}
    for model_name, model_times in measured_times.items():
        report[model_name] = {
            "fit_performed": True,
            "unit": "seconds",
            **model_times,
        }

    for baseline_name in BASELINE_DEFINITIONS:
        report[baseline_name] = {
            "fit_performed": False,
            "unit": "seconds",
            "total_seconds": None,
            "mean_seconds_per_origin": None,
            "per_origin": [],
        }

    return report


def main():
    arguments = parse_arguments()
    data = generate_demand_data(
        days=arguments.history_days,
        end_date=arguments.end_date,
    )
    report = evaluate_rolling_origins(
        data,
        min_history_days=arguments.min_history_days,
        horizon_days=arguments.horizon_days,
        step_days=arguments.step_days,
        model_factories=EXPERIMENTAL_MODEL_FACTORIES,
    )
    measured_times = report.pop("model_training_times")

    report["dataset"]["description"] = (
        "Synthetic daily demand for four SKU/warehouse series. Demand is "
        "generated from fixed base values, weekday factors, a small linear "
        "trend, and deterministic uniform noise."
    )
    report["dataset"]["generation"] = {
        "history_days": arguments.history_days,
        "fixed_end_date": arguments.end_date.isoformat(),
        "seed_method": "SKU plus ISO calendar date",
        "noise_range": [0.75, 1.25],
        "demand_is_simulated": True,
    }
    report["evaluation"]["model_fitting"] = (
        "At each common rolling origin, the Random Forest and each candidate "
        "are independently fitted on the same feature rows dated on or before "
        "that origin. Each fitted estimator uses the serving recursive "
        "forecast path."
    )
    report["model_configurations"] = {
        "random_forest": {
            "estimator": "RandomForestRegressor",
            "configuration": RANDOM_FOREST_PARAMS.copy(),
            "random_seed": RANDOM_FOREST_PARAMS["random_state"],
        },
        **{
            name: {
                "estimator": config["estimator"],
                "configuration": config["parameters"].copy(),
                "random_seed": config["random_seed"],
            }
            for name, config in EXPERIMENTAL_MODEL_CONFIGS.items()
        },
        **{
            name: {
                "type": "baseline",
                "definition": definition,
                "random_seed": None,
            }
            for name, definition in BASELINE_DEFINITIONS.items()
        },
    }
    report["training_times"] = _training_time_report(measured_times)
    report["feature_columns"] = FEATURE_COLUMNS.copy()
    report["reproducibility"] = {
        "python": platform.python_version(),
        "numpy": numpy.__version__,
        "pandas": pandas.__version__,
        "scikit_learn": sklearn.__version__,
        "git_revision": get_git_revision(),
        "git_worktree_dirty": get_git_worktree_dirty(),
    }

    output_path = arguments.report.resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )

    print(json.dumps(report["metrics"]["overall"], indent=2, allow_nan=False))
    print(f"\nExperiment report saved to {output_path}")


if __name__ == "__main__":
    main()
