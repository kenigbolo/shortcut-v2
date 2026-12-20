import math

from app.schemas import CargoInput, ScoreResult, ShipInput

R_NM = 3440.065
LONG_BALLAST_NM = 200.0
DEFAULT_SPEED_KNOTS = 14.0
LONG_BALLAST_SPEED_KNOTS = 12.0
BASE_CO2_KG_PER_TONNE_MILE = 0.02


def haversine_nm(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    return 2 * R_NM * math.asin(math.sqrt(a))


def _confidence(cargo: CargoInput, ship: ShipInput) -> float:
    missing = 0
    optional_values = [
        cargo.volume,
        cargo.arrivalDate,
        ship.deadWeight,
        ship.destinationPort,
        ship.departureDate,
    ]
    for value in optional_values:
        if value is None:
            missing += 1
    confidence = 1.0 - (0.1 * missing)
    return round(max(0.0, min(1.0, confidence)), 2)


def score(cargo: CargoInput, ship: ShipInput) -> ScoreResult:
    if ship.availableSpace <= 0:
        utilization_pct = 0.0
    else:
        utilization_pct = min(cargo.weight / ship.availableSpace, 1.0) * 100.0
    utilization_pct = round(utilization_pct, 4)

    ballast_nm = haversine_nm(
        ship.presentPort.lat,
        ship.presentPort.lon,
        cargo.presentPort.lat,
        cargo.presentPort.lon,
    )
    ballast_nm = round(ballast_nm, 4)

    suggested_speed_knots = (
        LONG_BALLAST_SPEED_KNOTS if ballast_nm > LONG_BALLAST_NM else DEFAULT_SPEED_KNOTS
    )

    speed_factor = suggested_speed_knots / DEFAULT_SPEED_KNOTS
    distance_factor = 1 + (ballast_nm / 500.0)
    co2_kg_per_tonne_mile = round(
        BASE_CO2_KG_PER_TONNE_MILE * speed_factor * distance_factor,
        4,
    )

    confidence = _confidence(cargo, ship)

    explanation = (
        f"Utilization {utilization_pct:.1f}% based on cargo {cargo.weight}t "
        f"against ship space {ship.availableSpace}t. "
        f"Ballast distance {ballast_nm:.1f} nm from {ship.presentPort.name} to {cargo.presentPort.name} "
        f"at suggested speed {suggested_speed_knots:.1f} knots. "
        f"CO2 estimate scaled by speed and ballast distance ({ballast_nm:.1f} nm)."
    )

    return ScoreResult(
        cargoId=cargo.id,
        shipId=ship.id,
        utilizationPct=utilization_pct,
        ballastNm=ballast_nm,
        co2KgPerTonneMile=co2_kg_per_tonne_mile,
        suggestedSpeedKnots=suggested_speed_knots,
        confidence=confidence,
        explanation=explanation,
    )
