from collections.abc import Callable, Iterable, Mapping
from time import perf_counter

import numpy as np
import pandas as pd

from app.ml.demand_features import (
    FEATURE_COLUMNS,
    create_features,
    validate_demand_data,
)
from app.ml.demand_forecasting import (
    RANDOM_FOREST_PARAMS,
    build_random_forest,
)
from app.ml.forecast_service import forecast_product


MODEL_NAMES = (
    "random_forest",
    "naive",
    "moving_average_7",
    "seasonal_naive_7",
)
SEASON_LENGTH_DAYS = 7
MIN_FEATURE_HISTORY_DAYS = 15


def _validate_horizon(horizon_days):
    if not isinstance(horizon_days, int) or horizon_days < 1:
        raise ValueError("horizon_days must be a positive integer.")


def _numeric_values(
    values: Iterable[float],
    label: str,
    require_nonnegative: bool,
) -> np.ndarray:
    try:
        numeric_values = np.asarray(list(values), dtype=float)
    except (TypeError, ValueError) as error:
        raise ValueError(f"{label} must contain numeric values.") from error

    if numeric_values.ndim != 1 or numeric_values.size == 0:
        raise ValueError(f"{label} must contain at least one value.")
    if not np.isfinite(numeric_values).all():
        raise ValueError(f"{label} contains non-finite values.")
    if require_nonnegative and (numeric_values < 0).any():
        raise ValueError(f"{label} cannot contain negative demand.")

    return numeric_values


def _history_values(history) -> np.ndarray:
    return _numeric_values(history, "History", require_nonnegative=True)


def naive_forecast(history, horizon_days=7):
    _validate_horizon(horizon_days)
    values = _history_values(history)
    return [float(values[-1])] * horizon_days


def moving_average_forecast(history, horizon_days=7, window_days=7):
    _validate_horizon(horizon_days)
    if not isinstance(window_days, int) or window_days < 1:
        raise ValueError("window_days must be a positive integer.")

    values = _history_values(history)
    if values.size < window_days:
        raise ValueError(
            f"Moving average requires at least {window_days} observations."
        )

    average = float(np.mean(values[-window_days:]))
    return [average] * horizon_days


def seasonal_naive_forecast(
    history,
    horizon_days=7,
    season_length_days=SEASON_LENGTH_DAYS,
):
    _validate_horizon(horizon_days)
    if not isinstance(season_length_days, int) or season_length_days < 1:
        raise ValueError("season_length_days must be a positive integer.")

    values = _history_values(history)
    if values.size < season_length_days:
        raise ValueError(
            "Seasonal naive forecasting requires at least "
            f"{season_length_days} observations."
        )

    last_season = values[-season_length_days:]
    return [
        float(last_season[index % season_length_days])
        for index in range(horizon_days)
    ]


def calculate_metrics(actual, predicted):
    actual_values = _numeric_values(
        actual,
        "Actual values",
        require_nonnegative=True,
    )
    predicted_values = _numeric_values(
        predicted,
        "Predicted values",
        require_nonnegative=False,
    )

    if actual_values.size != predicted_values.size:
        raise ValueError("Actual and predicted values must have equal lengths.")

    absolute_errors = np.abs(actual_values - predicted_values)
    nonzero_actuals = actual_values != 0
    actual_total = float(np.abs(actual_values).sum())

    mape = (
        float(
            np.mean(
                absolute_errors[nonzero_actuals]
                / np.abs(actual_values[nonzero_actuals])
            )
            * 100
        )
        if nonzero_actuals.any()
        else None
    )
    wape = (
        float(absolute_errors.sum() / actual_total * 100)
        if actual_total > 0
        else None
    )

    return {
        "samples": int(actual_values.size),
        "mae": float(absolute_errors.mean()),
        "rmse": float(np.sqrt(np.square(absolute_errors).mean())),
        "mape_percent": mape,
        "wape_percent": wape,
        "mape_nonzero_actuals": int(nonzero_actuals.sum()),
        "zero_actuals": int((~nonzero_actuals).sum()),
    }


def rolling_origin_dates(
    data,
    min_history_days=90,
    horizon_days=7,
    step_days=7,
):
    frame = validate_demand_data(data)
    _validate_horizon(horizon_days)

    if (
        not isinstance(min_history_days, int)
        or min_history_days < MIN_FEATURE_HISTORY_DAYS
    ):
        raise ValueError(
            "min_history_days must be at least "
            f"{MIN_FEATURE_HISTORY_DAYS} to build lag features."
        )
    if not isinstance(step_days, int) or step_days < 1:
        raise ValueError("step_days must be a positive integer.")

    all_dates = pd.DatetimeIndex(sorted(frame["date"].unique()))
    expected_dates = pd.date_range(
        start=all_dates[0],
        end=all_dates[-1],
        freq="D",
    )
    if not all_dates.equals(expected_dates):
        raise ValueError("Evaluation data must contain consecutive daily dates.")

    for (sku, warehouse), series in frame.groupby(
        ["sku", "warehouse"],
        sort=True,
    ):
        series_dates = pd.DatetimeIndex(sorted(series["date"].unique()))
        if not series_dates.equals(expected_dates):
            raise ValueError(
                "Each SKU/warehouse history must cover the same complete "
                f"daily date range; missing dates for {sku}/{warehouse}."
            )

    last_origin_index = len(all_dates) - horizon_days - 1
    if last_origin_index < min_history_days - 1:
        raise ValueError(
            "Insufficient dates for the requested history and forecast horizon."
        )

    return [
        all_dates[index]
        for index in range(
            min_history_days - 1,
            last_origin_index + 1,
            step_days,
        )
    ]


def _metrics_by_model(records):
    actual = [record["actual"] for record in records]
    model_names = tuple(records[0]["forecasts"])
    return {
        model_name: calculate_metrics(
            actual,
            [record["forecasts"][model_name] for record in records],
        )
        for model_name in model_names
    }


def _evaluation_panel(data):
    frame = validate_demand_data(data)
    dates = pd.DatetimeIndex(sorted(frame["date"].unique()))
    if dates.empty:
        raise ValueError("Evaluation data must contain dates.")

    expected_dates = pd.date_range(dates[0], dates[-1], freq="D")
    if not dates.equals(expected_dates):
        raise ValueError("Evaluation data must contain consecutive daily dates.")

    series_count = 0
    for (sku, warehouse), series in frame.groupby(
        ["sku", "warehouse"],
        sort=True,
    ):
        series_dates = pd.DatetimeIndex(sorted(series["date"].unique()))
        if not series_dates.equals(expected_dates):
            raise ValueError(
                "Each SKU/warehouse history must cover the same complete "
                f"daily date range; missing dates for {sku}/{warehouse}."
            )
        series_count += 1

    return frame, dates, series_count


def evaluate_rolling_origins(
    data,
    min_history_days=90,
    horizon_days=7,
    step_days=7,
    model_factory: Callable = build_random_forest,
    model_factories: Mapping[str, Callable] | None = None,
):
    frame, dates, series_count = _evaluation_panel(data)
    origins = rolling_origin_dates(
        frame,
        min_history_days=min_history_days,
        horizon_days=horizon_days,
        step_days=step_days,
    )

    candidate_factories = dict(model_factories or {})
    reserved_names = set(MODEL_NAMES)
    if reserved_names.intersection(candidate_factories):
        raise ValueError(
            "Additional model names cannot replace a production model or baseline."
        )
    if any(not callable(factory) for factory in candidate_factories.values()):
        raise TypeError("Every model factory must be callable.")

    model_factories_by_name = {
        "random_forest": model_factory,
        **candidate_factories,
    }
    training_times = {
        model_name: []
        for model_name in model_factories_by_name
    }
    prediction_records = []
    for origin in origins:
        training_history = frame.loc[frame["date"] <= origin].copy()
        training_features = create_features(training_history)
        if training_features.empty:
            raise ValueError(
                f"No training feature rows are available at origin {origin.date()}."
            )

        fitted_models = {}
        for model_name, factory in model_factories_by_name.items():
            model = factory()
            fit_started = perf_counter()
            model.fit(
                training_features[FEATURE_COLUMNS],
                training_features["demand_quantity"],
            )
            training_times[model_name].append({
                "origin": origin.date().isoformat(),
                "seconds": perf_counter() - fit_started,
            })
            fitted_models[model_name] = model

        future_data = frame.loc[
            (frame["date"] > origin)
            & (frame["date"] <= origin + pd.Timedelta(days=horizon_days))
        ]
        expected_targets = pd.date_range(
            origin + pd.Timedelta(days=1),
            periods=horizon_days,
            freq="D",
        )

        for (sku, warehouse), history in training_history.groupby(
            ["sku", "warehouse"],
            sort=True,
        ):
            history = history.sort_values("date", kind="stable")
            actual_series = future_data.loc[
                (future_data["sku"] == sku)
                & (future_data["warehouse"] == warehouse)
            ].set_index("date")["demand_quantity"]
            actual_series = actual_series.reindex(expected_targets)
            if actual_series.isna().any():
                raise ValueError(
                    f"Missing actual target values for {sku}/{warehouse} "
                    f"after origin {origin.date()}."
                )

            forecasts = {
                model_name: [
                    item["predicted_demand"]
                    for item in forecast_product(
                        model,
                        history,
                        days=horizon_days,
                    )
                ]
                for model_name, model in fitted_models.items()
            }
            forecasts.update({
                "naive": naive_forecast(
                    history["demand_quantity"],
                    horizon_days,
                ),
                "moving_average_7": moving_average_forecast(
                    history["demand_quantity"],
                    horizon_days,
                ),
                "seasonal_naive_7": seasonal_naive_forecast(
                    history["demand_quantity"],
                    horizon_days,
                ),
            })

            for horizon_index, target_date in enumerate(expected_targets):
                prediction_records.append({
                    "origin": origin.date().isoformat(),
                    "target_date": target_date.date().isoformat(),
                    "horizon_day": horizon_index + 1,
                    "sku": sku,
                    "warehouse": warehouse,
                    "actual": float(actual_series.loc[target_date]),
                    "forecasts": {
                        model_name: float(values[horizon_index])
                        for model_name, values in forecasts.items()
                    },
                })

    first_prediction_date = min(
        record["target_date"] for record in prediction_records
    )
    last_prediction_date = max(
        record["target_date"] for record in prediction_records
    )

    per_product = []
    for (sku, warehouse), records in _group_records(
        prediction_records,
        ("sku", "warehouse"),
    ):
        per_product.append({
            "sku": sku,
            "warehouse": warehouse,
            "metrics": _metrics_by_model(records),
        })

    per_horizon = []
    for (horizon_day,), records in _group_records(
        prediction_records,
        ("horizon_day",),
    ):
        per_horizon.append({
            "horizon_day": horizon_day,
            "metrics": _metrics_by_model(records),
        })

    per_origin = []
    for (origin,), records in _group_records(
        prediction_records,
        ("origin",),
    ):
        per_origin.append({
            "origin": origin,
            "metrics": _metrics_by_model(records),
        })

    data_origins = (
        sorted(frame["data_origin"].dropna().astype(str).unique())
        if "data_origin" in frame.columns
        else []
    )
    return {
        "dataset": {
            "record_count": int(len(frame)),
            "series_count": series_count,
            "sku_count": int(frame["sku"].nunique()),
            "warehouse_count": int(frame["warehouse"].nunique()),
            "date_start": dates[0].date().isoformat(),
            "date_end": dates[-1].date().isoformat(),
            "data_origin": (
                data_origins[0]
                if len(data_origins) == 1
                else data_origins or ["UNSPECIFIED"]
            ),
        },
        "evaluation": {
            "method": "expanding-window rolling origin with recursive forecasts",
            "horizon_days": horizon_days,
            "min_history_days": min_history_days,
            "step_days": step_days,
            "number_of_origins": len(origins),
            "forecast_origins": [
                origin.date().isoformat() for origin in origins
            ],
            "forecast_period_start": first_prediction_date,
            "forecast_period_end": last_prediction_date,
        },
        "random_forest": {
            "estimator": "RandomForestRegressor",
            "configuration": RANDOM_FOREST_PARAMS.copy(),
            "feature_columns": FEATURE_COLUMNS.copy(),
        },
        "model_training_times": {
            model_name: {
                "total_seconds": float(sum(entry["seconds"] for entry in timings)),
                "mean_seconds_per_origin": float(
                    np.mean([entry["seconds"] for entry in timings])
                ),
                "per_origin": timings,
            }
            for model_name, timings in training_times.items()
        },
        "metrics": {
            "overall": _metrics_by_model(prediction_records),
            "per_product": per_product,
            "per_horizon_day": per_horizon,
            "per_origin": per_origin,
            "zero_handling": {
                "mape": (
                    "Zero-actual observations are excluded from the MAPE "
                    "denominator and counted in zero_actuals."
                ),
                "wape": (
                    "WAPE is undefined (null) when the sum of absolute "
                    "actual demand is zero."
                ),
                "scale": "MAPE and WAPE are percentages.",
            },
        },
        "prediction_records": prediction_records,
    }


def _group_records(records, keys):
    grouped = {}
    for record in records:
        key = tuple(record[column] for column in keys)
        grouped.setdefault(key, []).append(record)
    return sorted(grouped.items())
