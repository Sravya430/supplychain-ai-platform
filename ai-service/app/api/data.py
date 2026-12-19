import logging

from fastapi import APIRouter, HTTPException

from app.services.data_exploration import (
    get_data_summary,
    get_available_data,
)
from app.database.connection import DatabaseConfigurationError
from app.database.repository import (
    get_demand_history,
    get_demand_history_summary,
    get_demand_history_origin_counts,
)

logger = logging.getLogger(__name__)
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

    except Exception:
        logger.exception("Unable to generate data summary")
        raise HTTPException(
            status_code=500,
            detail="Unable to generate data summary due to an internal service error.",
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

    except Exception:
        logger.exception("Unable to retrieve database records")
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve database records due to an internal service error.",
        )


@router.get("/demand-history")
def demand_history():
    try:
        return {
            "records": get_demand_history(30),
            "note": "Each row includes its declared data_origin; ACTUAL labels are not source-verified.",
        }

    except DatabaseConfigurationError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except Exception:
        logger.exception("Unable to retrieve demand history")
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve demand history due to an internal service error.",
        )


@router.get("/demand-history/summary")
def demand_history_summary():
    try:
        summary = get_demand_history_summary()
        origins = get_demand_history_origin_counts()
        return {
            "summary": summary,
            "origin_counts": origins,
            "data_origin": "MIXED" if len(origins) > 1 else (origins[0]["data_origin"] if origins else "NONE"),
            "note": (
                "ACTUAL is a declared label only; the current schema does not "
                "record source provenance or validation evidence."
            ),
        }

    except DatabaseConfigurationError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except Exception:
        logger.exception("Unable to summarize demand history")
        raise HTTPException(
            status_code=500,
            detail="Unable to summarize demand history due to an internal service error.",
        )
