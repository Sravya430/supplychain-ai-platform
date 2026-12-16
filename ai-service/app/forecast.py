
from fastapi import APIRouter, HTTPException

from app.ml.forecast_service import generate_seven_day_forecast

router = APIRouter(
    prefix="/api/forecast",
    tags=["Demand Forecasting"],
)


@router.get("/demand")
def get_demand_forecast():
    """
    Generate a seven-day demand forecast for all products.
    """

    try:
        result = generate_seven_day_forecast()
        return {
            "success": True,
            "message": "Demand forecast generated successfully",
            "data": result,
        }

    except FileNotFoundError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Forecast generation failed: {str(error)}",
        )
