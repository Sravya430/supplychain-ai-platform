import argparse
import json
import os
import platform
import time
from datetime import date
from functools import partial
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
    build_extra_trees,
    build_gradient_boosting,
)
from app.ml.robustness import summarize_seed_metrics, summarize_values
from app.scripts.evaluate_demand_model import (
    get_git_revision,
    get_git_worktree_dirty,
)


BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_REPORT_PATH = BASE_DIR / "reports" / "demand_forecast_robustness.json"
DEFAULT_END_DATE = date(2025, 12, 31)
SEEDS = (7, 21, 42, 84, 123)
CANDIDATE_NAMES = ("extra_trees", "gradient_boosting")
BASELINE_NAMES = ("naive", "moving_average_7", "seasonal_naive_7")
METRIC_NAMES = ("mae", "rmse", "mape_percent", "wape_percent")
TIE_TOLERANCE = 1e-12


def parse_arguments():
    parser = argparse.ArgumentParser(
        description=(
            "Measure seed, origin, series, and horizon stability of "
            "Extra Trees and Gradient Boosting forecasts."
        )
    )
    parser.add_argument("--history-days", type=int, default=180)
    parser.add_argument("--end-date", type=date.fromisoformat, default=DEFAULT_END_DATE)
    parser.add_argument("--min-history-days", type=int, default=90)
    parser.add_argument("--horizon-days", type=int, default=7)
    parser.add_argument("--step-days", type=int, default=7)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT_PATH)
    return parser.parse_args()


def run_seed_sensitivity(data, seeds=SEEDS, **evaluation_options):
    seeds = tuple(seeds)
    if not seeds or len(set(seeds)) != len(seeds):
        raise ValueError("seeds must be a non-empty sequence of unique values.")
    if any(not isinstance(seed, int) or seed < 0 for seed in seeds):
        raise ValueError("Every seed must be a nonnegative integer.")

    results = {}
    started = time.perf_counter()
    factories = {
        "extra_trees": build_extra_trees,
        "gradient_boosting": build_gradient_boosting,
    }

    for seed in seeds:
        seed_factories = {
            model_name: partial(factory, random_seed=seed)
            for model_name, factory in factories.items()
        }
        results[seed] = evaluate_rolling_origins(
            data,
            model_factories=seed_factories,
            **evaluation_options,
        )

    _assert_seed_runs_aligned(results)
    return results, time.perf_counter() - started


def _record_key(record):
    return (
        record["origin"],
        record["target_date"],
        record["sku"],
        record["warehouse"],
        record["horizon_day"],
    )


def _record_index(records):
    return {_record_key(record): record for record in records}


def _assert_seed_runs_aligned(seed_runs):
    reference_seed = next(iter(seed_runs))
    reference = seed_runs[reference_seed]
    reference_records = _record_index(reference["prediction_records"])

    for seed, run in seed_runs.items():
        if run["evaluation"]["forecast_origins"] != (
            reference["evaluation"]["forecast_origins"]
        ):
            raise ValueError(f"Forecast origins differ for seed {seed}.")

        records = _record_index(run["prediction_records"])
        if records.keys() != reference_records.keys():
            raise ValueError(f"Target records differ for seed {seed}.")

        for key, reference_record in reference_records.items():
            record = records[key]
            if record["actual"] != reference_record["actual"]:
                raise ValueError(f"Actual target differs for seed {seed}: {key}.")
            for model_name in ("random_forest", *BASELINE_NAMES):
                if (
                    record["forecasts"][model_name]
                    != reference_record["forecasts"][model_name]
                ):
                    raise ValueError(
                        f"Reference forecast {model_name} differs for seed "
                        f"{seed}: {key}."
                    )


def _model_breakdown(evaluation, model_name):
    metrics = evaluation["metrics"]
    return {
        "overall": metrics["overall"][model_name],
        "per_series": [
            {
                "sku": item["sku"],
                "warehouse": item["warehouse"],
                "metrics": item["metrics"][model_name],
            }
            for item in metrics["per_product"]
        ],
        "per_horizon_day": [
            {
                "horizon_day": item["horizon_day"],
                "metrics": item["metrics"][model_name],
            }
            for item in metrics["per_horizon_day"]
        ],
        "per_origin": [
            {
                "origin": item["origin"],
                "metrics": item["metrics"][model_name],
            }
            for item in metrics["per_origin"]
        ],
    }


def _candidate_seed_results(seed_runs, candidate_name):
    return {
        str(seed): _model_breakdown(evaluation, candidate_name)
        for seed, evaluation in seed_runs.items()
    }


def _series_stability(seed_runs, candidate_name, reference):
    output = []
    for series_index, reference_series in enumerate(
        reference["metrics"]["per_product"]
    ):
        per_seed = {
            seed: evaluation["metrics"]["per_product"][series_index]["metrics"][
                candidate_name
            ]
            for seed, evaluation in seed_runs.items()
        }
        random_forest_metrics = reference_series["metrics"]["random_forest"]
        summary = summarize_seed_metrics(per_seed)
        output.append({
            "sku": reference_series["sku"],
            "warehouse": reference_series["warehouse"],
            "random_forest": random_forest_metrics,
            "metrics_by_seed": {
                str(seed): metrics
                for seed, metrics in per_seed.items()
            },
            "across_seeds": summary,
            "consistently_underperforms_random_forest": all(
                metrics["mae"] > random_forest_metrics["mae"]
                for metrics in per_seed.values()
            ),
        })
    return output


def _horizon_stability(seed_runs, candidate_name, reference):
    output = []
    for horizon_index, reference_horizon in enumerate(
        reference["metrics"]["per_horizon_day"]
    ):
        per_seed = {
            seed: evaluation["metrics"]["per_horizon_day"][horizon_index][
                "metrics"
            ][candidate_name]
            for seed, evaluation in seed_runs.items()
        }
        random_forest_metrics = reference_horizon["metrics"]["random_forest"]
        summary = summarize_seed_metrics(per_seed)
        output.append({
            "horizon_day": reference_horizon["horizon_day"],
            "random_forest": random_forest_metrics,
            "metrics_by_seed": {
                str(seed): metrics
                for seed, metrics in per_seed.items()
            },
            "across_seeds": summary,
            "mae_difference_mean": summary["mae"]["mean"]
            - random_forest_metrics["mae"],
            "mae_difference_std": summary["mae"]["std"],
        })
    return output


def _origin_stability(seed_runs, candidate_name, reference):
    per_origin = []
    mean_differences = []
    wins = ties = losses = 0

    for origin_index, reference_origin in enumerate(
        reference["metrics"]["per_origin"]
    ):
        random_forest_metrics = reference_origin["metrics"]["random_forest"]
        per_seed = {
            seed: evaluation["metrics"]["per_origin"][origin_index]["metrics"][
                candidate_name
            ]
            for seed, evaluation in seed_runs.items()
        }
        mae_differences = {
            seed: metrics["mae"] - random_forest_metrics["mae"]
            for seed, metrics in per_seed.items()
        }
        rmse_differences = {
            seed: metrics["rmse"] - random_forest_metrics["rmse"]
            for seed, metrics in per_seed.items()
        }
        mae_summary = summarize_seed_metrics(per_seed)["mae"]
        rmse_summary = summarize_seed_metrics(per_seed)["rmse"]
        mean_difference = mae_summary["mean"] - random_forest_metrics["mae"]
        mean_differences.append(mean_difference)

        if mean_difference < -TIE_TOLERANCE:
            wins += 1
        elif mean_difference > TIE_TOLERANCE:
            losses += 1
        else:
            ties += 1

        per_origin.append({
            "origin": reference_origin["origin"],
            "random_forest": random_forest_metrics,
            "candidate_metrics_by_seed": {
                str(seed): metrics
                for seed, metrics in per_seed.items()
            },
            "mae_difference_by_seed": {
                str(seed): difference
                for seed, difference in mae_differences.items()
            },
            "rmse_difference_by_seed": {
                str(seed): difference
                for seed, difference in rmse_differences.items()
            },
            "candidate_mae_across_seeds": mae_summary,
            "candidate_rmse_across_seeds": rmse_summary,
            "mean_mae_difference_vs_random_forest": mean_difference,
            "std_mae_difference_across_seeds": mae_summary["std"],
        })

    difference_summary = summarize_values(mean_differences)
    return {
        "wins": wins,
        "ties": ties,
        "losses": losses,
        "mean_origin_mae_difference": difference_summary["mean"],
        "std_origin_mae_difference": difference_summary["std"],
        "min_origin_mae_difference": difference_summary["min"],
        "max_origin_mae_difference": difference_summary["max"],
        "comparison_rule": (
            "Each origin's candidate MAE is averaged across seeds, then "
            "compared with the fixed Random Forest MAE; ties use tolerance "
            f"{TIE_TOLERANCE}."
        ),
        "per_origin": per_origin,
    }


def _check_phase_b_benchmark(reference_run):
    benchmark_path = BASE_DIR / "reports" / "demand_forecast_evaluation.json"
    if not benchmark_path.exists():
        return {
            "checked": False,
            "reason": "Phase B benchmark report is unavailable.",
        }

    benchmark = json.loads(benchmark_path.read_text(encoding="utf-8"))
    benchmark_records = _record_index(benchmark["prediction_records"])
    current_records = _record_index(reference_run["prediction_records"])
    if benchmark_records.keys() != current_records.keys():
        raise ValueError("The robustness run does not match Phase B target records.")

    for key, benchmark_record in benchmark_records.items():
        current_record = current_records[key]
        if benchmark_record["actual"] != current_record["actual"]:
            raise ValueError(f"Phase B actual differs at {key}.")
        for model_name in ("random_forest", *BASELINE_NAMES):
            if (
                benchmark_record["forecasts"][model_name]
                != current_record["forecasts"][model_name]
            ):
                raise ValueError(
                    f"Phase B {model_name} forecast differs at {key}."
                )

    for model_name in ("random_forest", *BASELINE_NAMES):
        if (
            benchmark["metrics"]["overall"][model_name]
            != reference_run["metrics"]["overall"][model_name]
        ):
            raise ValueError(f"Phase B {model_name} metrics differ.")

    return {
        "checked": True,
        "report": "demand_forecast_evaluation.json",
        "matched_prediction_records": len(benchmark_records),
    }


def _training_time_summary(seed_runs):
    model_names = ("random_forest", *CANDIDATE_NAMES)
    result = {}
    for model_name in model_names:
        by_seed = {}
        all_origin_seconds = []
        for seed, evaluation in seed_runs.items():
            timing = evaluation["model_training_times"][model_name]
            by_seed[str(seed)] = {
                "total_fit_seconds": timing["total_seconds"],
                "mean_fit_seconds_per_origin": (
                    timing["mean_seconds_per_origin"]
                ),
            }
            all_origin_seconds.extend(
                entry["seconds"] for entry in timing["per_origin"]
            )

        result[model_name] = {
            "fit_time_by_seed": by_seed,
            "mean_fit_seconds_per_origin_across_runs": summarize_values(
                all_origin_seconds
            )["mean"],
            "std_fit_seconds_per_origin_across_runs": summarize_values(
                all_origin_seconds
            )["std"],
            "total_fit_seconds_across_runs": float(sum(all_origin_seconds)),
        }

    return result


def _candidate_configurations(seeds):
    output = {}
    for model_name in CANDIDATE_NAMES:
        configuration = EXPERIMENTAL_MODEL_CONFIGS[model_name]
        base_parameters = configuration["parameters"].copy()
        base_parameters.pop("random_state", None)
        output[model_name] = {
            "estimator": configuration["estimator"],
            "parameters_except_random_state": base_parameters,
            "random_state_parameter": "random_state",
            "parameters_by_seed": {
                str(seed): {
                    **base_parameters,
                    "random_state": seed,
                }
                for seed in seeds
            },
        }
    return output


def _build_report(seed_runs, arguments):
    reference = seed_runs[next(iter(seed_runs))]
    benchmark_check = _check_phase_b_benchmark(reference)
    seed_sensitivity = {}
    for candidate_name in CANDIDATE_NAMES:
        per_seed = _candidate_seed_results(seed_runs, candidate_name)
        overall_by_seed = {
            seed: result["overall"]
            for seed, result in (
                (int(seed), breakdown)
                for seed, breakdown in per_seed.items()
            )
        }
        seed_sensitivity[candidate_name] = {
            "metrics_by_seed": per_seed,
            "overall_across_seeds": summarize_seed_metrics(overall_by_seed),
            "origin_stability": _origin_stability(
                seed_runs,
                candidate_name,
                reference,
            ),
            "series_stability": _series_stability(
                seed_runs,
                candidate_name,
                reference,
            ),
            "horizon_stability": _horizon_stability(
                seed_runs,
                candidate_name,
                reference,
            ),
        }

    origin_dates = reference["evaluation"]["forecast_origins"]
    target_dates_by_origin = {}
    for record in reference["prediction_records"]:
        target_dates_by_origin.setdefault(record["origin"], set()).add(
            record["target_date"]
        )

    report = {
        "dataset": {
            **reference["dataset"],
            "description": (
                "Synthetic daily demand for four SKU/warehouse series. "
                "Demand is generated from fixed base values, weekday "
                "factors, a small linear trend, and deterministic noise."
            ),
            "generation": {
                "history_days": arguments.history_days,
                "fixed_end_date": arguments.end_date.isoformat(),
                "seed_method": "SKU plus ISO calendar date",
                "noise_range": [0.75, 1.25],
                "demand_is_simulated": True,
            },
        },
        "evaluation": {
            "method": "expanding-window rolling origin with recursive forecasts",
            "minimum_history_days": arguments.min_history_days,
            "horizon_days": arguments.horizon_days,
            "step_days": arguments.step_days,
            "number_of_origins": len(origin_dates),
            "forecast_origins": origin_dates,
            "target_dates_by_origin": {
                origin: sorted(targets)
                for origin, targets in sorted(target_dates_by_origin.items())
            },
            "forecast_period_start": reference["evaluation"][
                "forecast_period_start"
            ],
            "forecast_period_end": reference["evaluation"][
                "forecast_period_end"
            ],
            "feature_columns": FEATURE_COLUMNS.copy(),
            "fit_policy": (
                "At every origin, all estimators fit the same feature rows "
                "dated on or before that origin. Each estimator uses the "
                "serving recursive forecast function; future actuals are "
                "used only for scoring."
            ),
        },
        "random_forest_reference": {
            "estimator": "RandomForestRegressor",
            "configuration": RANDOM_FOREST_PARAMS.copy(),
            "random_seed": RANDOM_FOREST_PARAMS["random_state"],
            "metrics": _model_breakdown(reference, "random_forest"),
        },
        "baseline_reference": {
            name: _model_breakdown(reference, name)
            for name in BASELINE_NAMES
        },
        "seed_sensitivity": {
            "seeds": list(seed_runs),
            "standard_deviation": "Population standard deviation (ddof=0).",
            "candidate_models": seed_sensitivity,
        },
        "model_configurations": {
            "extra_trees": _candidate_configurations(list(seed_runs))[
                "extra_trees"
            ],
            "gradient_boosting": _candidate_configurations(list(seed_runs))[
                "gradient_boosting"
            ],
        },
        "runtime": {
            "total_experiment_seconds": None,
            "fit_time_measurement": (
                "perf_counter around estimator.fit only; values are "
                "environment-dependent."
            ),
            "estimators": _training_time_summary(seed_runs),
            "environment": {
                "platform": platform.platform(),
                "logical_cpu_count": os.cpu_count(),
                "python": platform.python_version(),
                "numpy": numpy.__version__,
                "pandas": pandas.__version__,
                "scikit_learn": sklearn.__version__,
            },
            "memory_and_artifact_measurements": {
                "memory_bytes_measured": False,
                "candidate_artifacts_saved": False,
                "production_artifact_modified": False,
                "note": (
                    "Candidate estimators were evaluated in memory only; "
                    "no candidate or production model artifact was written."
                ),
            },
        },
        "benchmark_preservation_check": benchmark_check,
        "reproducibility": {
            "git_revision": get_git_revision(),
            "git_worktree_dirty": get_git_worktree_dirty(),
        },
        "limitations": [
            "Evaluation uses simulated data, not real customer demand.",
            "Only four SKU/warehouse series and 12 weekly origins are available.",
            "There are no zero-demand actuals in this dataset.",
            "Results do not establish production accuracy or statistical significance.",
            "Calendar continuity, stockout censoring, and real-data missing-value policies remain unresolved.",
        ],
    }
    return report


def main():
    arguments = parse_arguments()
    started = time.perf_counter()
    data = generate_demand_data(
        days=arguments.history_days,
        end_date=arguments.end_date,
    )
    seed_runs, _ = run_seed_sensitivity(
        data,
        min_history_days=arguments.min_history_days,
        horizon_days=arguments.horizon_days,
        step_days=arguments.step_days,
    )
    report = _build_report(seed_runs, arguments)
    report["runtime"]["total_experiment_seconds"] = (
        time.perf_counter() - started
    )

    output_path = arguments.report.resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )

    print(json.dumps({
        model_name: {
            seed: result["overall"]["mae"]
            for seed, result in candidate["metrics_by_seed"].items()
        }
        for model_name, candidate in report["seed_sensitivity"][
            "candidate_models"
        ].items()
    }, indent=2, allow_nan=False))
    print(f"\nRobustness report saved to {output_path}")


if __name__ == "__main__":
    main()
