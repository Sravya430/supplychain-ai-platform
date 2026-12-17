
from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from app.ml.forecast_service import ForecastUnavailable, generate_seven_day_forecast

router = APIRouter(
    prefix="/api/forecast",
    tags=["Demand Forecasting"],
)


@router.get("/demand")
def get_demand_forecast(source: Literal["actual", "simulated"] = Query(default="actual")):
    """
    Generate a seven-day demand forecast for all products.
    """

    try:
        result = generate_seven_day_forecast(source=source)
        return {
            "success": True,
            "message": "Demand forecast generated successfully",
            "data": result,
        }

    except (FileNotFoundError, ForecastUnavailable) as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Forecast generation failed due to an internal service error.",
        )
