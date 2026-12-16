
import json

from app.ml.forecast_service import generate_seven_day_forecast


def main():
    print("Generating seven-day demand forecasts...\n")

    result = generate_seven_day_forecast()

    print(json.dumps(result, indent=4))

    print("\nFORECAST SUMMARY")
    print("-" * 45)

    for product in result["results"]:
        print(f"\n{product['product_name']} ({product['sku']})")
        print(f"Warehouse: {product['warehouse']}")
        print(
            f"Total predicted demand: "
            f"{product['total_predicted_demand']}"
        )

        for day in product["forecast"]:
            print(
                f"Day {day['day']}: "
                f"{day['date']} - "
                f"{day['predicted_demand']} units"
            )


if __name__ == "__main__":
    main()
