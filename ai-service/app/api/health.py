
from fastapi import APIRouter, HTTPException

from app.database.connection import get_connection

router = APIRouter(prefix="/api/health", tags=["Health"])


@router.get("/")
def health_check():
    return {
        "status": "UP",
        "service": "SupplyChain AI Intelligence Service",
        "environment": "development",
        "message": "Python AI service is running successfully",
    }


@router.get("/database")
def database_health():
    connection = None

    try:
        connection = get_connection()
        cursor = connection.cursor()
        cursor.execute("SELECT current_database()")
        database_name = cursor.fetchone()[0]
        cursor.close()

        return {
            "status": "UP",
            "database": database_name,
            "message": "PostgreSQL connection successful",
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail={
                "status": "DOWN",
                "message": "Unable to connect to PostgreSQL",
            },
        )

    finally:
        if connection is not None:
            connection.close()
