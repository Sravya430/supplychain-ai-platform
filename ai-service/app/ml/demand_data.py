
import random
from datetime import date, timedelta

import pandas as pd


PRODUCTS = [
    {
        "sku": "SKU-1001",
        "product_name": "Wireless Barcode Scanner",
        "category": "Electronics",
        "warehouse": "Mumbai",
        "base_demand": 4,
    },
    {
        "sku": "SKU-1002",
        "product_name": "Industrial Packaging Tape",
        "category": "Packaging",
        "warehouse": "Bengaluru",
        "base_demand": 12,
    },
    {
        "sku": "SKU-1003",
        "product_name": "Smart Temperature Sensor",
        "category": "IoT Devices",
        "warehouse": "Hyderabad",
        "base_demand": 3,
    },
    {
        "sku": "SKU-1004",
        "product_name": "Heavy Duty Storage Box",
        "category": "Storage",
        "warehouse": "Chennai",
        "base_demand": 6,
    },
]


def generate_demand_data(days=180, end_date=None):
    if not isinstance(days, int) or days < 1:
        raise ValueError("days must be a positive integer.")

    records = []
    end_date = end_date or date.today()

    if not isinstance(end_date, date):
        raise TypeError("end_date must be a datetime.date value.")

    weekday_factors = {
        0: 1.10,
        1: 1.05,
        2: 1.00,
        3: 1.08,
        4: 1.15,
        5: 0.85,
        6: 0.65,
    }

    for product in PRODUCTS:
        for day_offset in range(days - 1, -1, -1):
            current_date = end_date - timedelta(days=day_offset)

            rng = random.Random(
                f"{product['sku']}-{current_date}"
            )

            trend = 1 + ((days - day_offset) / days) * 0.10
            weekday_factor = weekday_factors[current_date.weekday()]
            noise = rng.uniform(0.75, 1.25)

            demand = round(
                product["base_demand"]
                * weekday_factor
                * trend
                * noise
            )

            records.append({
                "date": current_date,
                "sku": product["sku"],
                "product_name": product["product_name"],
                "category": product["category"],
                "warehouse": product["warehouse"],
                "demand_quantity": max(0, demand),
                "data_origin": "SIMULATED",
            })

    return pd.DataFrame(records)


if __name__ == "__main__":
    df = generate_demand_data()

    print("Generated demand records:", len(df))
    print(df.head())
