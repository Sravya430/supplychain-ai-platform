
import random
from datetime import date, timedelta

from app.database.connection import get_connection
from app.database.repository import get_inventory_records


# Number of days of demo demand history to generate.
HISTORY_DAYS = 180

# Illustrative daily demand averages by product category.
# These are synthetic assumptions, not measured business demand.
CATEGORY_BASE_DEMAND = {
    "Electronics": 4,
    "Packaging": 12,
    "IoT Devices": 3,
    "Storage": 6,
}

WEEKDAY_FACTORS = {
    0: 1.00,
    1: 1.05,
    2: 1.08,
    3: 1.10,
    4: 1.15,
    5: 0.80,
    6: 0.65,
}


def create_demand_table(cursor):
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS demand_history (
            id BIGSERIAL PRIMARY KEY,
            sku VARCHAR(50) NOT NULL,
            warehouse VARCHAR(100) NOT NULL,
            demand_date DATE NOT NULL,
            demand_quantity INTEGER NOT NULL
                CHECK (demand_quantity >= 0),
            data_origin VARCHAR(20) NOT NULL DEFAULT 'SIMULATED'
                CHECK (data_origin IN ('SIMULATED', 'ACTUAL')),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

            CONSTRAINT uq_demand_sku_warehouse_date
                UNIQUE (sku, warehouse, demand_date),

            CONSTRAINT fk_demand_inventory
                FOREIGN KEY (sku)
                REFERENCES inventory(sku)
                ON DELETE CASCADE
        )
    """)


def generate_daily_demand(product, demand_date):
    sku = product["sku"]
    category = product["category"] or "Electronics"

    base_demand = CATEGORY_BASE_DEMAND.get(category, 5)
    weekday_factor = WEEKDAY_FACTORS[demand_date.weekday()]

    # A deterministic seed makes repeated runs reproducible.
    rng = random.Random(f"{sku}-{demand_date.isoformat()}")

    # Small variation around the assumed baseline.
    noise = rng.uniform(0.75, 1.25)

    demand = round(base_demand * weekday_factor * noise)

    return max(0, demand)


def seed_demo_demand():
    products = get_inventory_records()

    if not products:
        print("No inventory products found. Nothing to generate.")
        return

    connection = get_connection()

    inserted = 0

    try:
        cursor = connection.cursor()

        create_demand_table(cursor)

        end_date = date.today()
        start_date = end_date - timedelta(days=HISTORY_DAYS - 1)

        for product in products:
            sku = product["sku"]
            warehouse = product["warehouse"] or "Unassigned"

            current_date = start_date

            while current_date <= end_date:
                quantity = generate_daily_demand(
                    product,
                    current_date,
                )

                cursor.execute(
                    """
                    INSERT INTO demand_history (
                        sku,
                        warehouse,
                        demand_date,
                        demand_quantity,
                        data_origin
                    )
                    VALUES (%s, %s, %s, %s, 'SIMULATED')
                    ON CONFLICT (
                        sku,
                        warehouse,
                        demand_date
                    )
                    DO NOTHING
                    """,
                    (sku, warehouse, current_date, quantity),
                )

                inserted += cursor.rowcount
                current_date += timedelta(days=1)

        connection.commit()

        print("Demo demand generation completed.")
        print(f"Products processed: {len(products)}")
        print(f"New records inserted: {inserted}")
        print(f"History period: {start_date} to {end_date}")

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()


if __name__ == "__main__":
    seed_demo_demand()
