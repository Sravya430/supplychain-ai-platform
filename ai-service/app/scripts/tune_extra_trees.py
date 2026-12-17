import argparse
import json
import os
import pickle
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
from app.ml.experimental_models import EXTRA_TREES_PARAMS, build_extra_trees
from app.ml.robustness import summarize_seed_metrics, summarize_values
from app.scripts.evaluate_demand_model import (
    get_git_revision,
    get_git_worktree_dirty,
)


BASE_DIR = Path(__file__).resolve().parents[2]
REPORT_DIR = BASE_DIR / "reports"
DEFAULT_REPORT_PATH = REPORT_DIR / "demand_forecast_tuning.json"
DEFAULT_END_DATE = date(2025, 12, 31)
SEEDS = (7, 21, 42, 84, 123)
BASELINE_NAMES = ("naive", "moving_average_7", "seasonal_naive_7")
TIE_TOLERANCE = 1e-12

TUNING_CONFIGS = (
    {
        "name": "control_200_12_2_1",
        "parameters": {
            "n_estimators": 200,
            "max_depth": 12,
            "min_samples_leaf": 2,
            "max_features": 1.0,
        },
        "rationale": "Existing Extra Trees control used in Phases C.1 and C.2.",
    },
    {
        "name": "trees_100",
        "parameters": {
            "n_estimators": 100,
            "max_depth": 12,
            "min_samples_leaf": 2,
            "max_features": 1.0,
        },
        "rationale": "Tests whether half the trees reduce fit cost without losing accuracy.",
    },
    {
        "name": "trees_400",
        "parameters": {
            "n_estimators": 400,
            "max_depth": 12,
            "min_samples_leaf": 2,
            "max_features": 1.0,
        },
        "rationale": "Tests whether a larger ensemble reduces seed variability or error.",
    },
    {
        "name": "depth_8",
        "parameters": {
            "n_estimators": 200,
            "max_depth": 8,
            "min_samples_leaf": 2,
            "max_features": 1.0,
        },
        "rationale": "Tests moderate depth restriction as a regularization control.",
    },
    {
        "name": "depth_unbounded",
        "parameters": {
            "n_estimators": 200,
            "max_depth": None,
            "min_samples_leaf": 2,
            "max_features": 1.0,
        },
        "rationale": "Checks whether the current depth cap limits useful tree structure.",
    },
    {
        "name": "leaf_1",
        "parameters": {
            "n_estimators": 200,
            "max_depth": 12,
            "min_samples_leaf": 1,
            "max_features": 1.0,
        },
        "rationale": "Tests less leaf regularization to identify underfitting.",
    },
    {
        "name": "leaf_4",
        "parameters": {
            "n_estimators": 200,
            "max_depth": 12,
            "min_samples_leaf": 4,
            "max_features": 1.0,
        },
        "rationale": "Tests stronger leaf regularization against noisy simulated demand.",
    },
    {
        "name": "features_0_8",
        "parameters": {
            "n_estimators": 200,
            "max_depth": 12,
            "min_samples_leaf": 2,
            "max_features": 0.8,
        },
        "rationale": "Tests feature subsampling while leaving tree complexity unchanged.",
    },
    {
        "name": "depth_8_leaf_4",
        "parameters": {
            "n_estimators": 200,
            "max_depth": 8,
            "min_samples_leaf": 4,
            "max_features": 1.0,
        },
        "rationale": "Tests the interaction of shallower trees and stronger leaf regularization.",
    },
    {
        "name": "trees_400_features_0_8",
        "parameters": {
            "n_estimators": 400,
            "max_depth": 12,
            "min_samples_leaf": 2,
            "max_features": 0.8,
        },
        "rationale": "Tests whether a larger ensemble offsets feature subsampling.",
    },
)


def parse_arguments():
    parser = argparse.ArgumentParser(
        description=(
            "Run a bounded Extra Trees hyperparameter comparison using "
            "the existing rolling-origin evaluator."
        )
    )
    parser.add_argument("--history-days", type=int, default=180)
    parser.add_argument(
        "--end-date",
        type=date.fromisoformat,
        default=DEFAULT_END_DATE,
    )
    parser.add_argument("--min-history-days", type=int, default=90)
    parser.add_argument("--horizon-days", type=int, default=7)
    parser.add_argument("--step-days", type=int, default=7)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT_PATH)
    return parser.parse_args()


def _validate_evaluation_arguments(arguments):
    expected = {
        "history_days": 180,
        "end_date": DEFAULT_END_DATE,
        "min_history_days": 90,
        "horizon_days": 7,
        "step_days": 7,
    }
    mismatches = {
        name: getattr(arguments, name)
        for name, value in expected.items()
        if getattr(arguments, name) != value
    }
    if mismatches:
        raise ValueError(
            "Phase C.3 uses the fixed Phase B/C evaluation window; "
            f"unsupported overrides: {mismatches}."
        )


def _validate_seeds(seeds):
    seeds = tuple(seeds)
    if not seeds or len(set(seeds)) != len(seeds):
        raise ValueError("seeds must be a non-empty sequence of unique values.")
    if any(not isinstance(seed, int) or seed < 0 for seed in seeds):
        raise ValueError("Every seed must be a nonnegative integer.")
    return seeds


def _validate_configurations(configurations):
    configurations = tuple(configurations)
    if not configurations:
        raise ValueError("At least one tuning configuration is required.")

    names = [configuration["name"] for configuration in configurations]
    if len(set(names)) != len(names):
        raise ValueError("Tuning configuration names must be unique.")

    valid_estimators = {100, 200, 400}
    valid_depths = {8, 12, None}
    valid_leaves = {1, 2, 4}
    valid_features = {0.8, 1.0}
    required_parameters = {
        "n_estimators",
        "max_depth",
        "min_samples_leaf",
        "max_features",
    }

    for configuration in configurations:
        parameters = configuration["parameters"]
        if set(parameters) != required_parameters:
            raise ValueError(
                f"Configuration {configuration['name']} must define exactly "
                f"{sorted(required_parameters)}."
            )
        if parameters["n_estimators"] not in valid_estimators:
            raise ValueError("n_estimators is outside the predefined search values.")
        if parameters["max_depth"] not in valid_depths:
            raise ValueError("max_depth is outside the predefined search values.")
        if parameters["min_samples_leaf"] not in valid_leaves:
            raise ValueError(
                "min_samples_leaf is outside the predefined search values."
            )
        if parameters["max_features"] not in valid_features:
            raise ValueError(
                "max_features is outside the predefined search values."
            )

    return configurations


def _model_size_diagnostics(model):
    estimators = list(model.estimators_)
    if not estimators:
        raise ValueError("Fitted Extra Trees model contains no estimators.")

    tree_depths = [int(estimator.tree_.max_depth) for estimator in estimators]
    tree_nodes = [int(estimator.tree_.node_count) for estimator in estimators]
    return {
        "tree_count": len(estimators),
        "mean_tree_depth": float(sum(tree_depths) / len(tree_depths)),
        "maximum_tree_depth": max(tree_depths),
        "total_tree_nodes": sum(tree_nodes),
        "serialized_pickle_bytes": len(
            pickle.dumps(model, protocol=pickle.HIGHEST_PROTOCOL)
        ),
    }


class _MeasuredEstimator:
    def __init__(self, estimator, size_records):
        self._estimator = estimator
        self._size_records = size_records
        self._size_measured = False

    def fit(self, features, target):
        self._estimator.fit(features, target)
        return self

    def predict(self, features):
        if not self._size_measured:
            self._size_records.append(
                _model_size_diagnostics(self._estimator)
            )
            self._size_measured = True
        return self._estimator.predict(features)


def _configuration_factory(configuration, seed, size_records):
    return partial(
        _create_measured_estimator,
        configuration=configuration,
        seed=seed,
        size_records=size_records,
    )


def _create_measured_estimator(configuration, seed, size_records):
    return _MeasuredEstimator(
        build_extra_trees(
            random_seed=seed,
            parameters=configuration["parameters"],
        ),
        size_records,
    )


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


def _assert_runs_aligned(seed_runs, configuration_names):
    reference_seed = next(iter(seed_runs))
    reference = seed_runs[reference_seed]
    reference_records = _record_index(reference["prediction_records"])

    for seed, evaluation in seed_runs.items():
        if evaluation["evaluation"]["forecast_origins"] != (
            reference["evaluation"]["forecast_origins"]
        ):
            raise ValueError(f"Forecast origins differ for seed {seed}.")

        records = _record_index(evaluation["prediction_records"])
        if records.keys() != reference_records.keys():
            raise ValueError(f"Forecast targets differ for seed {seed}.")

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
            missing = set(configuration_names) - set(record["forecasts"])
            if missing:
                raise ValueError(
                    f"Candidate forecasts are missing at {key}: {sorted(missing)}."
                )


def run_tuning_experiment(
    data,
    configurations=TUNING_CONFIGS,
    seeds=SEEDS,
    **evaluation_options,
):
    configurations = _validate_configurations(configurations)
    seeds = _validate_seeds(seeds)
    configuration_names = [configuration["name"] for configuration in configurations]
    seed_runs = {}
    size_records = {
        configuration_name: {seed: [] for seed in seeds}
        for configuration_name in configuration_names
    }

    started = time.perf_counter()
    for seed in seeds:
        model_factories = {
            configuration["name"]: _configuration_factory(
                configuration,
                seed,
                size_records[configuration["name"]][seed],
            )
            for configuration in configurations
        }
        seed_runs[seed] = evaluate_rolling_origins(
            data,
            model_factories=model_factories,
            **evaluation_options,
        )
    elapsed_seconds = time.perf_counter() - started

    _assert_runs_aligned(seed_runs, configuration_names)
    expected_origin_count = seed_runs[seeds[0]]["evaluation"]["number_of_origins"]
    for configuration_name, measurements_by_seed in size_records.items():
        for seed, measurements in measurements_by_seed.items():
            if len(measurements) != expected_origin_count:
                raise ValueError(
                    f"Model size was not measured at every origin for "
                    f"{configuration_name}, seed {seed}."
                )

    return seed_runs, size_records, elapsed_seconds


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


def _seed_model_breakdowns(seed_runs, model_name):
    return {
        str(seed): _model_breakdown(evaluation, model_name)
        for seed, evaluation in seed_runs.items()
    }


def _per_series_results(seed_runs, configuration_name, reference):
    output = []
    for index, reference_series in enumerate(reference["metrics"]["per_product"]):
        metrics_by_seed = {
            seed: evaluation["metrics"]["per_product"][index]["metrics"][
                configuration_name
            ]
            for seed, evaluation in seed_runs.items()
        }
        reference_metrics = reference_series["metrics"]["random_forest"]
        summary = summarize_seed_metrics(metrics_by_seed)
        output.append({
            "sku": reference_series["sku"],
            "warehouse": reference_series["warehouse"],
            "random_forest": reference_metrics,
            "metrics_by_seed": {
                str(seed): metrics
                for seed, metrics in metrics_by_seed.items()
            },
            "across_seeds": summary,
            "mean_mae_difference_vs_random_forest": (
                summary["mae"]["mean"] - reference_metrics["mae"]
            ),
            "worse_than_random_forest_for_every_seed": all(
                metrics["mae"] > reference_metrics["mae"]
                for metrics in metrics_by_seed.values()
            ),
        })
    return output


def _per_horizon_results(seed_runs, configuration_name, reference):
    output = []
    for index, reference_horizon in enumerate(
        reference["metrics"]["per_horizon_day"]
    ):
        metrics_by_seed = {
            seed: evaluation["metrics"]["per_horizon_day"][index]["metrics"][
                configuration_name
            ]
            for seed, evaluation in seed_runs.items()
        }
        reference_metrics = reference_horizon["metrics"]["random_forest"]
        summary = summarize_seed_metrics(metrics_by_seed)
        output.append({
            "horizon_day": reference_horizon["horizon_day"],
            "random_forest": reference_metrics,
            "metrics_by_seed": {
                str(seed): metrics
                for seed, metrics in metrics_by_seed.items()
            },
            "across_seeds": summary,
            "mean_mae_difference_vs_random_forest": (
                summary["mae"]["mean"] - reference_metrics["mae"]
            ),
        })
    return output


def _origin_results(seed_runs, configuration_name, reference):
    per_origin = []
    wins = ties = losses = 0
    mean_differences = []
    seed_origin_wins = seed_origin_ties = seed_origin_losses = 0

    for index, reference_origin in enumerate(reference["metrics"]["per_origin"]):
        reference_metrics = reference_origin["metrics"]["random_forest"]
        metrics_by_seed = {
            seed: evaluation["metrics"]["per_origin"][index]["metrics"][
                configuration_name
            ]
            for seed, evaluation in seed_runs.items()
        }
        differences = {
            seed: metrics["mae"] - reference_metrics["mae"]
            for seed, metrics in metrics_by_seed.items()
        }
        candidate_summary = summarize_seed_metrics(metrics_by_seed)
        mean_difference = (
            candidate_summary["mae"]["mean"] - reference_metrics["mae"]
        )
        mean_differences.append(mean_difference)
        if mean_difference < -TIE_TOLERANCE:
            wins += 1
        elif mean_difference > TIE_TOLERANCE:
            losses += 1
        else:
            ties += 1

        for difference in differences.values():
            if difference < -TIE_TOLERANCE:
                seed_origin_wins += 1
            elif difference > TIE_TOLERANCE:
                seed_origin_losses += 1
            else:
                seed_origin_ties += 1

        per_origin.append({
            "origin": reference_origin["origin"],
            "random_forest": reference_metrics,
            "candidate_metrics_by_seed": {
                str(seed): metrics
                for seed, metrics in metrics_by_seed.items()
            },
            "mae_difference_by_seed": {
                str(seed): difference
                for seed, difference in differences.items()
            },
            "candidate_mae_across_seeds": candidate_summary["mae"],
            "mean_mae_difference_vs_random_forest": mean_difference,
        })

    return {
        "wins": wins,
        "ties": ties,
        "losses": losses,
        "seed_origin_wins": seed_origin_wins,
        "seed_origin_ties": seed_origin_ties,
        "seed_origin_losses": seed_origin_losses,
        "mean_origin_mae_difference": summarize_values(
            mean_differences
        )["mean"],
        "std_origin_mae_difference": summarize_values(
            mean_differences
        )["std"],
        "comparison_rule": (
            "For origin-level counts, candidate MAE is averaged across seeds "
            "and compared to the fixed Random Forest MAE. Seed-origin counts "
            f"compare each individual seed; ties use tolerance {TIE_TOLERANCE}."
        ),
        "per_origin": per_origin,
    }


def _model_size_summary(size_records):
    fields = (
        "tree_count",
        "mean_tree_depth",
        "maximum_tree_depth",
        "total_tree_nodes",
        "serialized_pickle_bytes",
    )
    all_measurements = [
        measurement
        for measurements in size_records.values()
        for measurement in measurements
    ]
    return {
        "by_seed": {
            str(seed): {
                "fit_count": len(measurements),
                **{
                    field: summarize_values(
                        measurement[field] for measurement in measurements
                    )
                    for field in fields
                },
            }
            for seed, measurements in size_records.items()
        },
        "across_all_fits": {
            field: summarize_values(
                measurement[field] for measurement in all_measurements
            )
            for field in fields
        },
        "measurement_note": (
            "Tree counts, depths, and nodes are measured for each fitted "
            "estimator. serialized_pickle_bytes is an in-memory pickle size "
            "measurement only; no model file is written and it is not a "
            "joblib artifact-size guarantee."
        ),
    }


def _training_time_summary(seed_runs, configuration_name):
    per_seed = {}
    all_fit_seconds = []
    for seed, evaluation in seed_runs.items():
        timing = evaluation["model_training_times"][configuration_name]
        per_seed[str(seed)] = {
            "total_fit_seconds": timing["total_seconds"],
            "mean_fit_seconds_per_origin": timing["mean_seconds_per_origin"],
            "per_origin": timing["per_origin"],
        }
        all_fit_seconds.extend(
            entry["seconds"] for entry in timing["per_origin"]
        )

    return {
        "by_seed": per_seed,
        "total_fit_seconds_across_seeds": float(sum(all_fit_seconds)),
        "mean_fit_seconds_per_origin_across_seeds": summarize_values(
            all_fit_seconds
        )["mean"],
        "std_fit_seconds_per_origin_across_seeds": summarize_values(
            all_fit_seconds
        )["std"],
    }


def _configuration_results(
    seed_runs,
    configuration,
    size_records,
):
    name = configuration["name"]
    metrics_by_seed = _seed_model_breakdowns(seed_runs, name)
    overall_by_seed = {
        int(seed): breakdown["overall"]
        for seed, breakdown in metrics_by_seed.items()
    }
    reference = seed_runs[next(iter(seed_runs))]
    return {
        "rationale": configuration["rationale"],
        "parameters_except_random_state": configuration["parameters"],
        "parameters_by_seed": {
            str(seed): {
                **configuration["parameters"],
                "random_state": seed,
                "n_jobs": EXTRA_TREES_PARAMS["n_jobs"],
            }
            for seed in seed_runs
        },
        "metrics_by_seed": metrics_by_seed,
        "overall_across_seeds": summarize_seed_metrics(overall_by_seed),
        "per_series_across_seeds": _per_series_results(
            seed_runs,
            name,
            reference,
        ),
        "per_horizon_across_seeds": _per_horizon_results(
            seed_runs,
            name,
            reference,
        ),
        "origin_stability": _origin_results(
            seed_runs,
            name,
            reference,
        ),
        "training_time": _training_time_summary(seed_runs, name),
        "model_size": _model_size_summary(size_records),
    }


def _paired_metric_differences(candidate_metrics, control_metrics):
    return {
        metric_name: candidate_metrics[metric_name] - control_metrics[metric_name]
        for metric_name in (
            "mae",
            "rmse",
            "mape_percent",
            "wape_percent",
        )
        if (
            candidate_metrics[metric_name] is not None
            and control_metrics[metric_name] is not None
        )
    }


def _comparison_to_control(seed_runs, candidate_name, control_name):
    overall_differences_by_seed = {}
    for seed, evaluation in seed_runs.items():
        candidate = evaluation["metrics"]["overall"][candidate_name]
        control = evaluation["metrics"]["overall"][control_name]
        overall_differences_by_seed[str(seed)] = _paired_metric_differences(
            candidate,
            control,
        )

    metric_names = overall_differences_by_seed[str(next(iter(seed_runs)))].keys()
    overall_summary = {
        metric_name: summarize_values(
            values[metric_name]
            for values in overall_differences_by_seed.values()
        )
        for metric_name in metric_names
    }

    origin_rows = []
    origin_wins = origin_ties = origin_losses = 0
    seed_origin_wins = seed_origin_ties = seed_origin_losses = 0
    for origin_index, reference_origin in enumerate(
        next(iter(seed_runs.values()))["metrics"]["per_origin"]
    ):
        control_mae = reference_origin["metrics"][control_name]["mae"]
        differences = {
            seed: (
                evaluation["metrics"]["per_origin"][origin_index]["metrics"][
                    candidate_name
                ]["mae"]
                - evaluation["metrics"]["per_origin"][origin_index]["metrics"][
                    control_name
                ]["mae"]
            )
            for seed, evaluation in seed_runs.items()
        }
        summary = summarize_values(differences.values())
        if summary["mean"] < -TIE_TOLERANCE:
            origin_wins += 1
        elif summary["mean"] > TIE_TOLERANCE:
            origin_losses += 1
        else:
            origin_ties += 1
        for difference in differences.values():
            if difference < -TIE_TOLERANCE:
                seed_origin_wins += 1
            elif difference > TIE_TOLERANCE:
                seed_origin_losses += 1
            else:
                seed_origin_ties += 1
        origin_rows.append({
            "origin": reference_origin["origin"],
            "random_forest_mae": reference_origin["metrics"][
                "random_forest"
            ]["mae"],
            "control_mae": control_mae,
            "mae_difference_by_seed": {
                str(seed): difference
                for seed, difference in differences.items()
            },
            "mae_difference_across_seeds": summary,
        })

    series_rows = []
    reference_series = next(iter(seed_runs.values()))["metrics"]["per_product"]
    for series_index, series in enumerate(reference_series):
        differences_by_metric = {}
        for metric_name in (
            "mae",
            "rmse",
            "mape_percent",
            "wape_percent",
        ):
            differences_by_metric[metric_name] = {
                seed: (
                    evaluation["metrics"]["per_product"][series_index][
                        "metrics"
                    ][candidate_name][metric_name]
                    - evaluation["metrics"]["per_product"][series_index][
                        "metrics"
                    ][control_name][metric_name]
                )
                for seed, evaluation in seed_runs.items()
            }
        mae_differences = differences_by_metric["mae"]
        series_rows.append({
            "sku": series["sku"],
            "warehouse": series["warehouse"],
            "metric_differences_across_seeds": {
                metric_name: summarize_values(values.values())
                for metric_name, values in differences_by_metric.items()
            },
            "mae_difference_by_seed": {
                str(seed): difference
                for seed, difference in mae_differences.items()
            },
            "mean_mae_difference": summarize_values(
                mae_differences.values()
            )["mean"],
            "worse_than_control_for_every_seed": all(
                difference > TIE_TOLERANCE
                for difference in mae_differences.values()
            ),
        })

    horizon_rows = []
    reference_horizons = next(iter(seed_runs.values()))["metrics"][
        "per_horizon_day"
    ]
    for horizon_index, horizon in enumerate(reference_horizons):
        differences = {
            seed: (
                evaluation["metrics"]["per_horizon_day"][horizon_index][
                    "metrics"
                ][candidate_name]["mae"]
                - evaluation["metrics"]["per_horizon_day"][horizon_index][
                    "metrics"
                ][control_name]["mae"]
            )
            for seed, evaluation in seed_runs.items()
        }
        horizon_rows.append({
            "horizon_day": horizon["horizon_day"],
            "mae_difference_by_seed": {
                str(seed): difference
                for seed, difference in differences.items()
            },
            "mae_difference_across_seeds": summarize_values(
                differences.values()
            ),
        })

    origin_difference_summary = summarize_values(
        row["mae_difference_across_seeds"]["mean"]
        for row in origin_rows
    )
    return {
        "reference_configuration": control_name,
        "overall_metric_differences_by_seed": overall_differences_by_seed,
        "overall_metric_difference_across_seeds": overall_summary,
        "origin_comparison": {
            "wins": origin_wins,
            "ties": origin_ties,
            "losses": origin_losses,
            "mean_origin_mae_difference": origin_difference_summary["mean"],
            "std_origin_mae_difference": origin_difference_summary["std"],
            "min_origin_mae_difference": origin_difference_summary["min"],
            "max_origin_mae_difference": origin_difference_summary["max"],
            "seed_origin_wins": seed_origin_wins,
            "seed_origin_ties": seed_origin_ties,
            "seed_origin_losses": seed_origin_losses,
            "comparison_rule": (
                "Negative candidate-minus-control MAE is a candidate win; "
                f"ties use tolerance {TIE_TOLERANCE}."
            ),
            "per_origin": origin_rows,
        },
        "per_series_comparison": series_rows,
        "per_horizon_comparison": horizon_rows,
    }


def _combine_model_breakdowns(candidate, control, reference):
    combined = {
        "overall": {
            "candidate": candidate["overall"],
            "control": control["overall"],
            "random_forest": reference["overall"],
        },
    }
    group_mappings = (
        ("per_product", "per_series", ("sku", "warehouse")),
        ("per_horizon_day", "per_horizon_day", ("horizon_day",)),
        ("per_origin", "per_origin", ("origin",)),
    )
    for metric_group, breakdown_group, key_names in group_mappings:
        candidate_items = candidate[breakdown_group]
        control_items = control[breakdown_group]
        reference_items = reference[breakdown_group]
        if not (
            len(candidate_items) == len(control_items) == len(reference_items)
        ):
            raise ValueError(
                f"Metric records are not aligned in {breakdown_group}."
            )
        combined[metric_group] = []
        for candidate_item, control_item, reference_item in zip(
            candidate_items,
            control_items,
            reference_items,
            strict=True,
        ):
            keys = {
                key: candidate_item[key]
                for key in key_names
            }
            if any(
                candidate_item[key] != control_item[key]
                or candidate_item[key] != reference_item[key]
                for key in key_names
            ):
                raise ValueError(
                    f"Metric group keys differ in {breakdown_group}."
                )
            combined[metric_group].append({
                **keys,
                "metrics": {
                    "candidate": candidate_item["metrics"],
                    "control": control_item["metrics"],
                    "random_forest": reference_item["metrics"],
                },
            })
    return combined


def _add_control_comparisons(report):
    configurations = report["configurations"]
    control_name = "control_200_12_2_1"
    control_report = configurations[control_name]
    reference = report["random_forest_reference"]["metrics"]
    for candidate_name, candidate_report in configurations.items():
        seed_runs = {}
        for seed, candidate_breakdown in candidate_report[
            "metrics_by_seed"
        ].items():
            control_breakdown = control_report["metrics_by_seed"][seed]
            seed_runs[int(seed)] = {
                "metrics": _combine_model_breakdowns(
                    candidate_breakdown,
                    control_breakdown,
                    reference,
                )
            }
        candidate_report["comparison_to_control"] = _comparison_to_control(
            seed_runs,
            "candidate",
            "control",
        )
    return report


def _assert_phase_b_preserved(reference_run):
    report_path = REPORT_DIR / "demand_forecast_evaluation.json"
    if not report_path.exists():
        return {"checked": False, "reason": "Phase B report is unavailable."}

    report = json.loads(report_path.read_text(encoding="utf-8"))
    expected = _record_index(report["prediction_records"])
    actual = _record_index(reference_run["prediction_records"])
    if expected.keys() != actual.keys():
        raise ValueError("Tuning evaluation target records differ from Phase B.")
    for key, record in expected.items():
        current = actual[key]
        if record["actual"] != current["actual"]:
            raise ValueError(f"Phase B actual differs at {key}.")
        for model_name in ("random_forest", *BASELINE_NAMES):
            if record["forecasts"][model_name] != current["forecasts"][model_name]:
                raise ValueError(f"Phase B {model_name} differs at {key}.")
    for model_name in ("random_forest", *BASELINE_NAMES):
        if (
            report["metrics"]["overall"][model_name]
            != reference_run["metrics"]["overall"][model_name]
        ):
            raise ValueError(f"Phase B {model_name} metrics differ.")
    return {
        "checked": True,
        "matched_prediction_records": len(expected),
    }


def _assert_robustness_control_preserved(seed_runs, control_name):
    report_path = REPORT_DIR / "demand_forecast_robustness.json"
    if not report_path.exists():
        return {"checked": False, "reason": "Phase C.2 report is unavailable."}

    report = json.loads(report_path.read_text(encoding="utf-8"))
    expected_seeds = report["seed_sensitivity"]["seeds"]
    if expected_seeds != list(seed_runs):
        raise ValueError("Tuning seed set differs from Phase C.2.")

    expected_by_seed = report["seed_sensitivity"]["candidate_models"][
        "extra_trees"
    ]["metrics_by_seed"]
    for seed, evaluation in seed_runs.items():
        current = _model_breakdown(evaluation, control_name)
        if current != expected_by_seed[str(seed)]:
            raise ValueError(
                f"Extra Trees control metrics differ from Phase C.2 for seed {seed}."
            )

    return {
        "checked": True,
        "matched_seeds": list(seed_runs),
        "matched_metrics_per_seed": True,
    }


def _assert_phase_c1_control_preserved(seed_runs, control_name):
    report_path = REPORT_DIR / "demand_forecast_experiment_comparison.json"
    if not report_path.exists():
        return {"checked": False, "reason": "Phase C.1 report is unavailable."}

    report = json.loads(report_path.read_text(encoding="utf-8"))
    seed = 42
    if seed not in seed_runs:
        raise ValueError("Seed 42 is required to reproduce the Phase C.1 control.")
    current = seed_runs[seed]["metrics"]["overall"]
    if current[control_name] != report["metrics"]["overall"]["extra_trees"]:
        raise ValueError("Extra Trees control differs from Phase C.1 seed 42.")
    return {
        "checked": True,
        "matched_seed": seed,
        "matched_overall_metrics": True,
    }


def _target_dates_by_origin(reference):
    targets = {}
    for record in reference["prediction_records"]:
        targets.setdefault(record["origin"], set()).add(record["target_date"])
    return {
        origin: sorted(dates)
        for origin, dates in sorted(targets.items())
    }


def build_report(
    seed_runs,
    size_records,
    configurations,
    elapsed_seconds,
    arguments,
):
    reference = seed_runs[next(iter(seed_runs))]
    control = next(
        configuration
        for configuration in configurations
        if configuration["name"] == "control_200_12_2_1"
    )
    preservation_checks = {
        "phase_b": _assert_phase_b_preserved(reference),
        "phase_c1": _assert_phase_c1_control_preserved(
            seed_runs,
            control["name"],
        ),
        "phase_c2": _assert_robustness_control_preserved(
            seed_runs,
            control["name"],
        ),
    }
    configuration_results = {
        configuration["name"]: _configuration_results(
            seed_runs,
            configuration,
            size_records[configuration["name"]],
        )
        for configuration in configurations
    }
    for configuration_name, result in configuration_results.items():
        result["comparison_to_control"] = _comparison_to_control(
            seed_runs,
            configuration_name,
            control["name"],
        )

    report = {
        "dataset": {
            **reference["dataset"],
            "description": (
                "Synthetic daily demand for four SKU/warehouse series, "
                "generated from fixed base values, weekday factors, a small "
                "linear trend, and deterministic noise."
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
            "number_of_origins": reference["evaluation"]["number_of_origins"],
            "forecast_origins": reference["evaluation"]["forecast_origins"],
            "target_dates_by_origin": _target_dates_by_origin(reference),
            "forecast_period_start": reference["evaluation"][
                "forecast_period_start"
            ],
            "forecast_period_end": reference["evaluation"][
                "forecast_period_end"
            ],
            "feature_columns": FEATURE_COLUMNS.copy(),
            "fit_policy": (
                "Every tuning configuration is fitted on identical training "
                "feature rows at each origin and uses recursive serving "
                "forecasts. Future actuals are used only for scoring."
            ),
        },
        "seeds": {
            "values": list(seed_runs),
            "aggregation": "Population standard deviation (ddof=0).",
        },
        "random_forest_reference": {
            "estimator": "RandomForestRegressor",
            "configuration": RANDOM_FOREST_PARAMS.copy(),
            "metrics": _model_breakdown(reference, "random_forest"),
        },
        "baseline_reference": {
            baseline_name: _model_breakdown(reference, baseline_name)
            for baseline_name in BASELINE_NAMES
        },
        "configuration_selection": {
            "search_type": "Predefined bounded comparison; no Cartesian search.",
            "configuration_count": len(configurations),
            "parameter_values": {
                "n_estimators": [100, 200, 400],
                "max_depth": [8, 12, None],
                "min_samples_leaf": [1, 2, 4],
                "max_features": [0.8, 1.0],
            },
            "selection_note": (
                "Includes the established control, one-factor variations "
                "around it, and two limited interactions chosen to test "
                "regularization and ensemble/feature-subsampling effects."
            ),
        },
        "configurations": configuration_results,
        "runtime": {
            "total_experiment_seconds": elapsed_seconds,
            "fit_time_measurement": (
                "Evaluator perf_counter around each estimator.fit call; "
                "timings are environment-dependent."
            ),
            "machine": {
                "platform": platform.platform(),
                "logical_cpu_count": os.cpu_count(),
                "python": platform.python_version(),
                "numpy": numpy.__version__,
                "pandas": pandas.__version__,
                "scikit_learn": sklearn.__version__,
            },
            "production_artifact_modified": False,
            "candidate_artifacts_written": False,
        },
        "preservation_checks": preservation_checks,
        "reproducibility": {
            "git_revision": get_git_revision(),
            "git_worktree_dirty": get_git_worktree_dirty(),
        },
        "limitations": [
            "All demand observations are simulated; results are not production accuracy.",
            "The dataset contains only four SKU/warehouse series and 12 weekly origins.",
            "The simulated history has no zero-demand actuals and does not model stockouts, promotions, or real calendar irregularities.",
            "Seed and origin consistency on this small dataset do not establish statistical significance or real-world robustness.",
            "Pickle size is an in-memory complexity proxy and is not a saved joblib artifact size.",
        ],
    }
    return _add_control_comparisons(report)


def _protected_report_paths():
    return {
        (REPORT_DIR / "demand_forecast_evaluation.json").resolve(),
        (REPORT_DIR / "demand_forecast_experiment_comparison.json").resolve(),
        (REPORT_DIR / "demand_forecast_robustness.json").resolve(),
    }


def _validate_output_path(report_path):
    output_path = Path(report_path).resolve()
    if output_path in _protected_report_paths():
        raise ValueError(
            "The Phase B, C.1, and C.2 reports are protected and cannot be "
            "used as the Phase C.3 output path."
        )
    return output_path


def main():
    arguments = parse_arguments()
    _validate_evaluation_arguments(arguments)
    output_path = _validate_output_path(arguments.report)

    configurations = _validate_configurations(TUNING_CONFIGS)
    seeds = _validate_seeds(SEEDS)
    data = generate_demand_data(
        days=arguments.history_days,
        end_date=arguments.end_date,
    )
    seed_runs, size_records, elapsed_seconds = run_tuning_experiment(
        data,
        configurations=configurations,
        seeds=seeds,
        min_history_days=arguments.min_history_days,
        horizon_days=arguments.horizon_days,
        step_days=arguments.step_days,
    )
    report = build_report(
        seed_runs,
        size_records,
        configurations,
        elapsed_seconds,
        arguments,
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )

    print("Overall MAE across seeds (mean ± population standard deviation):")
    for name, result in report["configurations"].items():
        metric = result["overall_across_seeds"]["mae"]
        print(
            f"{name}: {metric['mean']:.6f} ± {metric['std']:.6f} "
            f"(min {metric['min']:.6f}, max {metric['max']:.6f})"
        )
    print(f"\nTuning report saved to {output_path}")


if __name__ == "__main__":
    main()
