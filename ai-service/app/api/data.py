
from fastapi import APIRouter, HTTPException

from app.services.data_exploration import (
    get_data_summary,
    get_available_data,
)
from app.database.connection import DatabaseConfigurationError
from app.database.repository import (
    get_demand_history,
    get_demand_history_summary,
)

router = APIRouter(prefix="/api/data", tags=["Data Exploration"])


@router.get("/summary")
def data_summary():
    try:
        return get_data_summary()

    except DatabaseConfigurationError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to generate data summary: {str(error)}",
        )


@router.get("/records")
def data_records():
    try:
        return get_available_data()

    except DatabaseConfigurationError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to retrieve database records: {str(error)}",
        )


@router.get("/demand-history")
def demand_history():
    try:
        return {
            "records": get_demand_history(30),
            "note": "These records are synthetic demonstration data.",
        }

    except DatabaseConfigurationError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to retrieve demand history: {str(error)}",
        )


@router.get("/demand-history/summary")
def demand_history_summary():
    try:
        return {
            "summary": get_demand_history_summary(),
            "data_origin": "SIMULATED",
            "note": (
                "This dataset is synthetic and must not be "
                "interpreted as actual business demand."
            ),
        }

    except DatabaseConfigurationError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to summarize demand history: {str(error)}",
        )
