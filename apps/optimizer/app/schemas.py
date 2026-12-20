from typing import List, Literal, Optional, Union

from pydantic import BaseModel


class PortInput(BaseModel):
    name: str
    lat: float
    lon: float


class CargoInput(BaseModel):
    id: str
    weight: float
    volume: Optional[float] = None
    presentPort: PortInput
    destinationPort: PortInput
    arrivalDate: Optional[str] = None


class ShipInput(BaseModel):
    id: str
    availableSpace: float
    deadWeight: Optional[float] = None
    presentPort: PortInput
    destinationPort: Optional[PortInput] = None
    departureDate: Optional[str] = None


class ScoreResult(BaseModel):
    cargoId: str
    shipId: str
    utilizationPct: float
    ballastNm: float
    co2KgPerTonneMile: float
    suggestedSpeedKnots: float
    confidence: float
    explanation: str


class ScoreRequest(BaseModel):
    cargo: CargoInput
    ship: ShipInput


class BatchScoreRequest(BaseModel):
    kind: Literal["cargo", "ship"]
    listing: Union[CargoInput, ShipInput]
    candidates: List[Union[CargoInput, ShipInput]]


class BatchScoreResponse(BaseModel):
    results: List[ScoreResult]
