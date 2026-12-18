
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.forecast import router as forecast_router
from app.core.config import settings
from app.api.health import router as health_router
from app.api.data import router as data_router

app = FastAPI(
    title=settings.APP_NAME,
    description="AI and machine learning services for SupplyChain AI.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    # Browser clients use the authenticated Spring BFF. FastAPI is a private
    # loopback service and deliberately does not grant the frontend CORS access.
    allow_origins=[],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(data_router)
app.include_router(forecast_router)
@app.get("/")
def root():
    return {
        "application": settings.APP_NAME,
        "status": "running",
        "documentation": "/docs",
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=settings.APP_PORT)
