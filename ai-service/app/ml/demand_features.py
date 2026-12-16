
import numpy as np
import pandas as pd


REQUIRED_DATA_COLUMNS = (
    "date",
    "sku",
    "warehouse",
    "demand_quantity",
)

FEATURE_COLUMNS = [
    "lag_1",
    "lag_7",
    "lag_14",
    "rolling_mean_7",
    "rolling_mean_14",
    "day_of_week",
    "month",
]


def validate_demand_data(data):
    if not isinstance(data, pd.DataFrame):
        raise TypeError("Demand data must be provided as a pandas DataFrame.")

    if data.empty:
        raise ValueError("Demand data must contain at least one row.")

    missing_columns = [
        column for column in REQUIRED_DATA_COLUMNS
        if column not in data.columns
    ]
    if missing_columns:
        raise ValueError(
            f"Demand data is missing required columns: {missing_columns}."
        )

    frame = data.copy()
    required = list(REQUIRED_DATA_COLUMNS)
    if frame[required].isna().any().any():
        missing = frame[required].isna().sum()
        missing = missing[missing > 0].to_dict()
        raise ValueError(f"Demand data contains missing required values: {missing}.")

    for column in ("sku", "warehouse"):
        identifiers = frame[column].astype("string").str.strip()
        if identifiers.eq("").any():
            raise ValueError(f"Demand data contains empty {column} values.")
        frame[column] = identifiers

    dates = pd.to_datetime(frame["date"], errors="coerce", utc=True)
    if dates.isna().any():
        invalid_count = int(dates.isna().sum())
        raise ValueError(
            f"Demand data contains {invalid_count} invalid date value(s)."
        )
    frame["date"] = dates.dt.tz_convert(None).dt.normalize()

    demand = pd.to_numeric(frame["demand_quantity"], errors="coerce")
    if demand.isna().any():
        raise ValueError("Demand data contains non-numeric demand values.")
    if not np.isfinite(demand.to_numpy(dtype=float)).all():
        raise ValueError("Demand data contains non-finite demand values.")
    if (demand < 0).any():
        raise ValueError("Demand values cannot be negative.")
    frame["demand_quantity"] = demand

    keys = ["sku", "warehouse", "date"]
    duplicate_rows = frame.duplicated(keys, keep=False)
    if duplicate_rows.any():
        examples = (
            frame.loc[duplicate_rows, keys]
            .head(3)
            .to_dict(orient="records")
        )
        raise ValueError(
            "Demand data contains duplicate SKU/warehouse/date records: "
            f"{examples}."
        )

    return frame


def create_features(data):
    df = validate_demand_data(data)
    grouping_columns = ["sku", "warehouse"]
    df = df.sort_values(
        [*grouping_columns, "date"],
        kind="stable",
    )

    grouped = df.groupby(grouping_columns, sort=False)["demand_quantity"]

    # Previous demand values
    df["lag_1"] = grouped.shift(1)
    df["lag_7"] = grouped.shift(7)
    df["lag_14"] = grouped.shift(14)

    # Historical rolling averages (exclude current day)
    df["rolling_mean_7"] = (
        df.groupby(grouping_columns, sort=False)["demand_quantity"]
        .transform(lambda s: s.shift(1).rolling(7).mean())
    )

    df["rolling_mean_14"] = (
        df.groupby(grouping_columns, sort=False)["demand_quantity"]
        .transform(lambda s: s.shift(1).rolling(14).mean())
    )

    df["day_of_week"] = df["date"].dt.day_of_week
    df["month"] = df["date"].dt.month

    return df.dropna(subset=FEATURE_COLUMNS).reset_index(drop=True)
