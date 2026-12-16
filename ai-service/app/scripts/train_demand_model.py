
from app.ml.demand_data import generate_demand_data
from app.ml.demand_forecasting import train_model


def main():
    print("Generating simulated demand data...")

    data = generate_demand_data(days=180)

    print(f"Generated {len(data)} records.")

    print("\nTraining Random Forest model...")

    results = train_model(data)

    print("\nMODEL EVALUATION")
    print("-" * 40)

    for key, value in results.items():
        print(f"{key}: {value}")

    print("\nTraining completed successfully.")


if __name__ == "__main__":
    main()
