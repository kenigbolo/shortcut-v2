from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def cargo_payload(**overrides):
    base = {
        "id": "cargo-1",
        "weight": 500.0,
        "volume": None,
        "presentPort": {"name": "Shanghai", "lat": 31.2304, "lon": 121.4737},
        "destinationPort": {"name": "Busan", "lat": 35.1796, "lon": 129.0756},
        "arrivalDate": None,
    }
    base.update(overrides)
    return base


def ship_payload(**overrides):
    base = {
        "id": "ship-1",
        "availableSpace": 1000.0,
        "deadWeight": None,
        "presentPort": {"name": "Ningbo", "lat": 29.8683, "lon": 121.5440},
        "destinationPort": None,
        "departureDate": None,
    }
    base.update(overrides)
    return base


def test_score_endpoint_returns_200_and_expected_keys():
    response = client.post("/v1/score", json={"cargo": cargo_payload(), "ship": ship_payload()})

    assert response.status_code == 200
    data = response.json()
    assert data["cargoId"] == "cargo-1"
    assert data["shipId"] == "ship-1"
    for key in [
        "cargoId",
        "shipId",
        "utilizationPct",
        "ballastNm",
        "co2KgPerTonneMile",
        "suggestedSpeedKnots",
        "confidence",
        "explanation",
    ]:
        assert key in data


def test_batch_endpoint_ranks_higher_utilization_candidate_first():
    cargo = cargo_payload(weight=500.0)
    low_util_ship = ship_payload(id="ship-low", availableSpace=2000.0)  # 25%
    high_util_ship = ship_payload(id="ship-high", availableSpace=500.0)  # 100%

    response = client.post(
        "/v1/score/batch",
        json={
            "kind": "cargo",
            "listing": cargo,
            "candidates": [low_util_ship, high_util_ship],
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert "results" in data
    results = data["results"]
    assert [r["shipId"] for r in results] == ["ship-high", "ship-low"]
    assert results[0]["utilizationPct"] > results[1]["utilizationPct"]
