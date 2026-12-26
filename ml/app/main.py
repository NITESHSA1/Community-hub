from datetime import datetime, timezone

import sklearn
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="CommunityHub ML Service", version="0.1.0")


class HealthResponse(BaseModel):
    status: str
    service: str
    sklearn_version: str
    timestamp: str


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="UP",
        service="communityhub-ml",
        sklearn_version=sklearn.__version__,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
