"""Main entry point for the Veyra Quant backend."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.core.config import settings
from app.core.database import init_db
from app.api.v1.markets import router as markets_router
from app.api.v1.strategies import router as strategies_router
from app.api.v1.backtesting import router as backtesting_router
from app.api.v1.risk import router as risk_router
from app.api.v1.regimes import router as regimes_router
from app.api.v1.experiments import router as experiments_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: initialize database
    init_db()
    yield


app = FastAPI(
    title="Veyra Quant API",
    description="Quantitative research and backtesting platform API",
    version="0.1.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    lifespan=lifespan,
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API versioned routes
app.include_router(markets_router, tags=["v1"])
app.include_router(strategies_router, tags=["v1"])
app.include_router(backtesting_router, tags=["v1"])
app.include_router(risk_router, tags=["v1"])
app.include_router(regimes_router, tags=["v1"])
app.include_router(experiments_router, tags=["v1"])


@app.get("/", include_in_schema=False)
async def root():
    return {"message": "Veyra Quant API", "version": "0.1.0"}


@app.get("/health", include_in_schema=False)
async def health():
    return {"status": "healthy"}