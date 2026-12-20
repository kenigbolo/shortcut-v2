from app.schemas import CargoInput, PortInput, ShipInput
from app.scoring import score


def make_cargo(**overrides):
    base = dict(
        id="cargo-1",
        weight=500.0,
        volume=None,
        presentPort=PortInput(name="Shanghai", lat=31.2304, lon=121.4737),
        destinationPort=PortInput(name="Busan", lat=35.1796, lon=129.0756),
        arrivalDate=None,
    )
    base.update(overrides)
    return CargoInput(**base)


def make_ship(**overrides):
    base = dict(
        id="ship-1",
        availableSpace=1000.0,
        deadWeight=None,
        presentPort=PortInput(name="Ningbo", lat=29.8683, lon=121.5440),
        destinationPort=None,
        departureDate=None,
    )
    base.update(overrides)
    return ShipInput(**base)


def test_score_is_deterministic_for_fixed_inputs():
    cargo = make_cargo()
    ship = make_ship()

    first = score(cargo, ship)
    second = score(cargo, ship)

    assert first == second
    assert first.cargoId == "cargo-1"
    assert first.shipId == "ship-1"
    assert first.utilizationPct == 50.0
    assert first.ballastNm > 0
    # ballast is ship present (Ningbo) -> cargo present (Shanghai), ~82nm
    assert 60 < first.ballastNm < 110
    assert first.suggestedSpeedKnots in (12.0, 14.0)
    assert first.co2KgPerTonneMile > 0


def test_utilization_is_capped_at_100_percent():
    cargo = make_cargo(weight=1500.0)
    ship = make_ship(availableSpace=1000.0)

    result = score(cargo, ship)

    assert result.utilizationPct == 100.0


def test_explanation_contains_utilization_and_distance_speed_fact():
    result = score(make_cargo(), make_ship())

    explanation = result.explanation.lower()
    assert "utilization" in explanation
    # distance/speed fact: should mention ballast/distance and/or knots/speed
    assert ("nm" in explanation) or ("nautical" in explanation) or ("distance" in explanation)
    assert ("knots" in explanation) or ("speed" in explanation)


def test_confidence_below_one_when_optional_fields_missing():
    # volume is missing and ship destination is missing
    cargo = make_cargo(volume=None)
    ship = make_ship(destinationPort=None)

    result = score(cargo, ship)

    assert result.confidence < 1.0
