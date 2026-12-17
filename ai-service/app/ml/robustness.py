import numpy as np


METRIC_NAMES = (
    "mae",
    "rmse",
    "mape_percent",
    "wape_percent",
)


def summarize_values(values):
    numeric_values = np.asarray(list(values), dtype=float)
    if numeric_values.size == 0:
        return {
            "mean": None,
            "std": None,
            "min": None,
            "max": None,
            "count": 0,
        }

    return {
        "mean": float(np.mean(numeric_values)),
        "std": float(np.std(numeric_values)),
        "min": float(np.min(numeric_values)),
        "max": float(np.max(numeric_values)),
        "count": int(numeric_values.size),
    }


def summarize_seed_metrics(seed_metrics):
    summary = {}
    for metric_name in METRIC_NAMES:
        values_by_seed = [
            (int(seed), metrics[metric_name])
            for seed, metrics in seed_metrics.items()
            if metrics[metric_name] is not None
        ]
        values = [value for _, value in values_by_seed]
        metric_summary = summarize_values(values)

        if metric_name == "mae" and values_by_seed:
            metric_summary["best_seed"] = min(
                values_by_seed,
                key=lambda item: (item[1], item[0]),
            )[0]
            metric_summary["worst_seed"] = max(
                values_by_seed,
                key=lambda item: (item[1], -item[0]),
            )[0]
        elif metric_name == "mae":
            metric_summary["best_seed"] = None
            metric_summary["worst_seed"] = None

        summary[metric_name] = metric_summary

    return summary
