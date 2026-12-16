
from fastapi import APIRouter, HTTPException

from app.services.data_exploration import (
    get_data_summary,
    get_available_data,
)

router = APIRouter(prefix="/api/data", tags=["Data Exploration"])


@router.get("/summary")
def data_summary():
    try:
        return get_data_summary()

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to generate data summary: {str(error)}",
        )


@router.get("/records")
def data_records():
    try:
        return get_available_data()

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to retrieve database records: {str(error)}",
        )
