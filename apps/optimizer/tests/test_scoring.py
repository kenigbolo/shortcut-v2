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


def test_co2_higher_when_ballast_distance_higher_same_speed():
    # Both cases keep ballast <= 200nm so suggested speed stays 14.0 knots.
    cargo = make_cargo(presentPort=PortInput(name="Shanghai", lat=31.2304, lon=121.4737))
    near_ship = make_ship(
        id="ship-near",
        presentPort=PortInput(name="Shanghai", lat=31.2304, lon=121.4737),
    )  # 0 nm ballast
    far_ship = make_ship(
        id="ship-far",
        presentPort=PortInput(name="Ningbo", lat=29.8683, lon=121.5440),
    )  # ~82 nm ballast

    near = score(cargo, near_ship)
    far = score(cargo, far_ship)

    assert near.suggestedSpeedKnots == 14.0
    assert far.suggestedSpeedKnots == 14.0
    assert far.ballastNm > near.ballastNm
    assert far.co2KgPerTonneMile > near.co2KgPerTonneMile


def test_co2_higher_at_higher_speed():
    # Shorter ballast stays at 14.0 knots; longer ballast crosses threshold to 12.0 knots.
    cargo = make_cargo(presentPort=PortInput(name="Shanghai", lat=31.2304, lon=121.4737))
    faster_ship = make_ship(
        id="ship-fast",
        presentPort=PortInput(name="NearNorth", lat=34.4, lon=121.4737),
    )  # ~190 nm, speed 14
    slower_ship = make_ship(
        id="ship-slow",
        presentPort=PortInput(name="FarNorth", lat=34.9, lon=121.4737),
    )  # ~220 nm, speed 12

    faster = score(cargo, faster_ship)
    slower = score(cargo, slower_ship)

    assert faster.suggestedSpeedKnots == 14.0
    assert slower.suggestedSpeedKnots == 12.0
    assert faster.suggestedSpeedKnots > slower.suggestedSpeedKnots
    assert faster.co2KgPerTonneMile > slower.co2KgPerTonneMile
