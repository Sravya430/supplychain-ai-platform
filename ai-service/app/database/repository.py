
from app.database.connection import get_connection


def fetch_all(query: str, parameters: tuple = ()):
    """
    Execute a read-only SQL query and return rows as dictionaries.
    """

    connection = get_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(query, parameters)

        column_names = [column[0] for column in cursor.description]
        rows = cursor.fetchall()

        return [
            dict(zip(column_names, row))
            for row in rows
        ]

    finally:
        connection.close()


def get_inventory_records():
    query = """
        SELECT
            id,
            sku,
            product_name,
            category,
            quantity,
            unit_price,
            warehouse,
            updated_at
        FROM inventory
        ORDER BY id
    """

    return fetch_all(query)


def get_shipment_records():
    query = """
        SELECT
            id,
            tracking_number,
            sku,
            product_name,
            quantity,
            origin,
            destination,
            carrier,
            status,
            estimated_delivery,
            created_at,
            updated_at
        FROM shipments
        ORDER BY id
    """

    return fetch_all(query)


def get_supplier_records():
    query = """
        SELECT
            id,
            supplier_code,
            supplier_name,
            category,
            city,
            country,
            rating,
            status
        FROM suppliers
        ORDER BY id
    """

    return fetch_all(query)


def get_demand_history(limit=30):
    query = """
        SELECT
            sku,
            warehouse,
            demand_date,
            demand_quantity,
            data_origin
        FROM demand_history
        ORDER BY demand_date DESC, sku
        LIMIT %s
    """

    return fetch_all(query, (limit,))


def get_demand_history_by_origin(data_origin):
    """Read the complete demand series for one explicitly selected origin."""
    query = """
        SELECT
            sku,
            warehouse,
            demand_date,
            demand_quantity,
            data_origin
        FROM demand_history
        WHERE data_origin = %s
        ORDER BY sku, warehouse, demand_date
    """
    return fetch_all(query, (data_origin,))


def get_demand_history_summary():
    query = """
        SELECT
            COUNT(*) AS total_records,
            COUNT(DISTINCT sku) AS product_count,
            COUNT(DISTINCT warehouse) AS warehouse_count,
            MIN(demand_date) AS first_date,
            MAX(demand_date) AS last_date,
            SUM(demand_quantity) AS total_demand,
            ROUND(AVG(demand_quantity), 2) AS average_daily_demand
        FROM demand_history
    """

    return fetch_all(query)[0]


def get_demand_history_origin_counts():
    query = """
        SELECT data_origin, COUNT(*) AS total_records,
               COUNT(DISTINCT sku) AS product_count,
               COUNT(DISTINCT (sku, warehouse)) AS series_count,
               MIN(demand_date) AS first_date,
               MAX(demand_date) AS last_date
        FROM demand_history
        GROUP BY data_origin
        ORDER BY data_origin
    """
    return fetch_all(query)
