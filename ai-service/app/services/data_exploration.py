
from app.database.repository import (
    get_inventory_records,
    get_shipment_records,
    get_supplier_records,
)


def get_data_summary():
    inventory = get_inventory_records()
    shipments = get_shipment_records()
    suppliers = get_supplier_records()

    total_stock = sum(
        int(item["quantity"] or 0)
        for item in inventory
    )

    inventory_by_category = {}

    for item in inventory:
        category = item["category"] or "Uncategorised"

        inventory_by_category[category] = (
            inventory_by_category.get(category, 0) + 1
        )

    stock_by_warehouse = {}

    for item in inventory:
        warehouse = item["warehouse"] or "Uncategorised"

        stock_by_warehouse[warehouse] = (
            stock_by_warehouse.get(warehouse, 0)
            + int(item["quantity"] or 0)
        )

    shipment_status = {}

    for item in shipments:
        status = item["status"] or "UNKNOWN"

        shipment_status[status] = (
            shipment_status.get(status, 0) + 1
        )

    supplier_status = {}

    for item in suppliers:
        status = item["status"] or "UNKNOWN"

        supplier_status[status] = (
            supplier_status.get(status, 0) + 1
        )

    rated_suppliers = [
        float(item["rating"])
        for item in suppliers
        if item["rating"] is not None
    ]

    average_supplier_rating = (
        round(sum(rated_suppliers) / len(rated_suppliers), 2)
        if rated_suppliers
        else None
    )

    return {
        "record_counts": {
            "inventory_products": len(inventory),
            "shipments": len(shipments),
            "suppliers": len(suppliers),
        },
        "inventory": {
            "total_stock_units": total_stock,
            "products_by_category": inventory_by_category,
            "stock_by_warehouse": stock_by_warehouse,
        },
        "shipments": {
            "status_distribution": shipment_status,
        },
        "suppliers": {
            "status_distribution": supplier_status,
            "average_rating": average_supplier_rating,
        },
    }


def get_available_data():
    return {
        "inventory": get_inventory_records(),
        "shipments": get_shipment_records(),
        "suppliers": get_supplier_records(),
    }
