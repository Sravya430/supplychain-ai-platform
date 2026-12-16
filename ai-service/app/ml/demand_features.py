
import pandas as pd


FEATURE_COLUMNS = [
    "lag_1",
    "lag_7",
    "lag_14",
    "rolling_mean_7",
    "rolling_mean_14",
    "day_of_week",
    "month",
]


def create_features(data):
    df = data.copy()

    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values(["sku", "date"])

    grouped = df.groupby("sku")["demand_quantity"]

    # Previous demand values
    df["lag_1"] = grouped.shift(1)
    df["lag_7"] = grouped.shift(7)
    df["lag_14"] = grouped.shift(14)

    # Historical rolling averages (exclude current day)
    df["rolling_mean_7"] = (
        df.groupby("sku")["demand_quantity"]
        .transform(lambda s: s.shift(1).rolling(7).mean())
    )

    df["rolling_mean_14"] = (
        df.groupby("sku")["demand_quantity"]
        .transform(lambda s: s.shift(1).rolling(14).mean())
    )

    df["day_of_week"] = df["date"].dt.dayofweek
    df["month"] = df["date"].dt.month

    return df.dropna().reset_index(drop=True)
