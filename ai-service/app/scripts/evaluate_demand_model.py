import argparse
import json
import platform
import subprocess
from datetime import date
from pathlib import Path

import numpy
import pandas
import sklearn

from app.ml.demand_data import generate_demand_data
from app.ml.evaluation import evaluate_rolling_origins


BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_REPORT_PATH = (
    BASE_DIR / "reports" / "demand_forecast_evaluation.json"
)
DEFAULT_END_DATE = date(2025, 12, 31)


def get_git_revision():
    try:
        result = subprocess.run(
            ["git", "rev-parse", "--verify", "HEAD"],
            cwd=BASE_DIR,
            check=True,
            capture_output=True,
            text=True,
            timeout=5,
        )
    except (
        OSError,
        subprocess.CalledProcessError,
        subprocess.TimeoutExpired,
    ):
        return None

    return result.stdout.strip() or None


def get_git_worktree_dirty():
    try:
        result = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=BASE_DIR,
            check=True,
            capture_output=True,
            text=True,
            timeout=5,
        )
    except (
        OSError,
        subprocess.CalledProcessError,
        subprocess.TimeoutExpired,
    ):
        return None

    return bool(result.stdout.strip())


def parse_arguments():
    parser = argparse.ArgumentParser(
        description=(
            "Compare recursive Random Forest forecasts with naive "
            "forecasting baselines."
        )
    )
    parser.add_argument("--history-days", type=int, default=180)
    parser.add_argument("--end-date", type=date.fromisoformat, default=DEFAULT_END_DATE)
    parser.add_argument("--min-history-days", type=int, default=90)
    parser.add_argument("--horizon-days", type=int, default=7)
    parser.add_argument("--step-days", type=int, default=7)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT_PATH)
    return parser.parse_args()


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
    )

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
        "A new Random Forest with the existing fixed configuration is fitted "
        "at each origin using rows dated on or before that origin. Each model "
        "and baseline receives the same origin and seven target dates."
    )
    report["baselines"] = {
        "naive": "Repeat the last observed demand for every horizon day.",
        "moving_average_7": (
            "Repeat the mean of the seven most recent observed values."
        ),
        "seasonal_naive_7": (
            "Repeat the previous seven observed daily values by weekday."
        ),
    }
    report["reproducibility"] = {
        "python": platform.python_version(),
        "numpy": numpy.__version__,
        "pandas": pandas.__version__,
        "scikit_learn": sklearn.__version__,
        "git_revision": get_git_revision(),
        "git_worktree_dirty": get_git_worktree_dirty(),
        "random_state": report["random_forest"]["configuration"]["random_state"],
    }

    output_path = arguments.report.resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )

    print(json.dumps(report["metrics"]["overall"], indent=2, allow_nan=False))
    print(f"\nEvaluation report saved to {output_path}")


if __name__ == "__main__":
    main()
