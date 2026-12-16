from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.models import Workplace


def test_full_journey_sequence_and_durations(
    client: TestClient,
    employee_headers: dict[str, str],
    workplace: Workplace,
    monkeypatch,
):
    base_utc = datetime(2026, 12, 16, 12, 0, 0, tzinfo=UTC)  # 09:00 BRT
    current_clock = {"now": base_utc}

    monkeypatch.setattr("app.routers.records.server_now_utc", lambda: current_clock["now"])

    # Step 1: Entrada (09:00 BRT)
    r1 = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 18.4,
        },
    )
    assert r1.status_code == 201
    d1 = r1.json()
    assert d1["summary"]["status"] == "trabalhando"
    assert d1["summary"]["next_action"] == "pausa"
    assert d1["record"]["recorded_at"].endswith("-03:00")

    # Step 2: Pausa (12:00 BRT -> 3h worked)
    current_clock["now"] = base_utc + timedelta(hours=3)
    r2 = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "pausa",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 15.0,
        },
    )
    assert r2.status_code == 201
    assert r2.json()["summary"]["status"] == "em_pausa"
    assert r2.json()["summary"]["next_action"] == "volta"

    # Step 3: Volta (13:00 BRT -> 1h pause)
    current_clock["now"] = base_utc + timedelta(hours=4)
    r3 = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "volta",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 12.0,
        },
    )
    assert r3.status_code == 201
    assert r3.json()["summary"]["status"] == "trabalhando"
    assert r3.json()["summary"]["next_action"] == "saida"

    # Step 4: Saida (17:00 BRT -> +4h worked = 7h total)
    current_clock["now"] = base_utc + timedelta(hours=8)
    r4 = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "saida",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
        },
    )
    assert r4.status_code == 201
    summary = r4.json()["summary"]
    assert summary["status"] == "concluido"
    assert summary["next_action"] is None
    assert summary["records_count"] == 4
    assert summary["worked_seconds"] == 7 * 3600
    assert summary["pause_seconds"] == 1 * 3600

    # Step 5: Any extra punch after journey completion is rejected with 400
    r5 = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
        },
    )
    assert r5.status_code == 400
    assert "concluída" in r5.json()["detail"]
    # Ensure summary still reflects 4 records
    today_resp = client.get("/api/records/today", headers=employee_headers)
    assert today_resp.status_code == 200
    assert today_resp.json()["status"] == "concluido"


def test_reject_out_of_order_and_duplicate(
    client: TestClient,
    employee_headers: dict[str, str],
    workplace: Workplace,
):
    # Cannot punch 'pausa' before 'entrada'
    r_bad = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "pausa",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
        },
    )
    assert r_bad.status_code == 400
    assert "Entrada" in r_bad.json()["detail"]

    # Valid 'entrada'
    r_ok = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
        },
    )
    assert r_ok.status_code == 201

    # Duplicate 'entrada' -> 409
    r_dup = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
        },
    )
    assert r_dup.status_code == 409

    # Skip 'pausa' and try 'saida' -> 400
    r_skip = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "saida",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
        },
    )
    assert r_skip.status_code == 400
    assert "Pausa" in r_skip.json()["detail"]


def test_block_outside_radius(
    client: TestClient,
    employee_headers: dict[str, str],
    workplace: Workplace,
):
    # ~555 m away (0.005 deg lat) > 100 m radius
    resp = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude + 0.005,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 15.0,
        },
    )
    assert resp.status_code == 403
    detail = resp.json()["detail"]
    assert "fora do raio" in detail
    assert "100 m" in detail


def test_reject_poor_gps_accuracy(
    client: TestClient,
    employee_headers: dict[str, str],
    workplace: Workplace,
):
    for bad_accuracy in (101.0, 7481.0):
        resp = client.post(
            "/api/records",
            headers=employee_headers,
            json={
                "record_type": "entrada",
                "latitude": workplace.latitude,
                "longitude": workplace.longitude,
                "gps_accuracy_meters": bad_accuracy,
            },
        )
        assert resp.status_code == 422
        assert "Precisão do GPS insuficiente" in resp.json()["detail"]
