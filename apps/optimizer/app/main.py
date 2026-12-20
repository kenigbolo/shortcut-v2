from typing import List

from fastapi import FastAPI, HTTPException

from app.schemas import (
    BatchScoreRequest,
    BatchScoreResponse,
    CargoInput,
    ScoreRequest,
    ScoreResult,
    ShipInput,
)
from app.scoring import score

app = FastAPI(title="Shortcut Optimizer", version="0.1.0")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/v1/score", response_model=ScoreResult)
def score_one(payload: ScoreRequest) -> ScoreResult:
    return score(payload.cargo, payload.ship)


def _rank_key(result: ScoreResult):
    # best-first: higher utilization, lower ballast, higher confidence
    return (-result.utilizationPct, result.ballastNm, -result.confidence)


@app.post("/v1/score/batch", response_model=BatchScoreResponse)
def score_batch(payload: BatchScoreRequest) -> BatchScoreResponse:
    results: List[ScoreResult] = []

    if payload.kind == "cargo":
        cargo = CargoInput.model_validate(payload.listing.model_dump())
        for candidate in payload.candidates:
            ship = ShipInput.model_validate(candidate.model_dump())
            results.append(score(cargo, ship))
    elif payload.kind == "ship":
        ship = ShipInput.model_validate(payload.listing.model_dump())
        for candidate in payload.candidates:
            cargo = CargoInput.model_validate(candidate.model_dump())
            results.append(score(cargo, ship))
    else:
        raise HTTPException(status_code=400, detail="Invalid kind")

    results.sort(key=_rank_key)
    return BatchScoreResponse(results=results)
