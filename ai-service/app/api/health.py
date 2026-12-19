
import hashlib

from fastapi import APIRouter, HTTPException

from app.core.config import settings
from app.database.connection import get_connection
from app.database.repository import get_demand_history_origin_counts
from app.ml.forecast_service import ForecastUnavailable, load_model, MODEL_PATH

router = APIRouter(prefix="/api/health", tags=["Health"])


def _sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


@router.get("/")
def health_check():
    return {
        "status": "UP",
        "service": "SupplyChain AI Intelligence Service",
        "environment": settings.APP_ENV,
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


@router.get("/readiness")
def forecast_readiness():
    artifact_available = MODEL_PATH.exists()
    artifact_sha256 = None
    artifact_loadable = False
    artifact_error = None
    if artifact_available:
        try:
            artifact_sha256 = _sha256_file(MODEL_PATH)
        except OSError:
            artifact_sha256 = None
        try:
            load_model()
            artifact_loadable = True
        except (FileNotFoundError, ForecastUnavailable) as error:
            artifact_error = str(error)
        except Exception:
            artifact_error = "Artifact validation failed in the serving runtime."
    else:
        artifact_error = "The configured demand_forecast.joblib artifact is missing."

    origin_counts = []
    database_available = False
    try:
        origin_counts = get_demand_history_origin_counts()
        database_available = True
    except Exception:
        pass

    counts = {row["data_origin"]: int(row["total_records"]) for row in origin_counts}
    actual_labeled_records = counts.get("ACTUAL", 0) if database_available else None
    simulated_records = counts.get("SIMULATED", 0) if database_available else None
    return {
        "service": "UP",
        "database": "UP" if database_available else "UNAVAILABLE",
        "demandHistoryAvailable": database_available,
        "modelArtifactAvailable": artifact_available,
        "modelArtifactSha256": artifact_sha256,
        "modelArtifactLoadable": artifact_loadable,
        "artifactModel": "RandomForestRegressor" if artifact_loadable else None,
        "demoForecastOperational": artifact_loadable,
        "actualDemandLabeledRecords": actual_labeled_records,
        "simulatedDemandRecords": simulated_records,
        "actualDemandSourceVerified": False,
        "actualForecastOperational": False,
        "forecastHorizonDays": 7,
        "reason": artifact_error,
        "note": "ACTUAL labels are not source-verified by the current database schema; the established model pipeline is simulated-only.",
    }
