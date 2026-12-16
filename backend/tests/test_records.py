from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.models import Workplace


def test_full_journey_sequence_and_durations(
    client: TestClient,
    employee_headers: dict[str, str],
    workplace: Workplace,
    employee_selfie_b64: str,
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
            "selfie_image_base64": employee_selfie_b64,
            "overtime_mode": "hora_extra",
        },
    )
    assert r1.status_code == 201
    d1 = r1.json()
    assert d1["summary"]["status"] == "trabalhando"
    assert d1["summary"]["next_action"] == "pausa"
    assert d1["record"]["recorded_at"].endswith("-03:00")
    assert d1["record"]["selfie_verified"] is True

    # Step 2: Pausa (12:00 BRT -> 3h worked, choosing 45 min flexible lunch)
    current_clock["now"] = base_utc + timedelta(hours=3)
    r2 = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "pausa",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 15.0,
            "selfie_image_base64": employee_selfie_b64,
            "planned_break_minutes": 45,
        },
    )
    assert r2.status_code == 201
    assert r2.json()["summary"]["status"] == "em_pausa"
    assert r2.json()["summary"]["next_action"] == "volta"
    assert r2.json()["summary"]["planned_break_minutes"] == 45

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
            "selfie_image_base64": employee_selfie_b64,
        },
    )
    assert r3.status_code == 201
    assert r3.json()["summary"]["status"] == "trabalhando"
    assert r3.json()["summary"]["next_action"] == "saida"

    # Step 4: Saida (19:00 BRT -> +6h worked = 9h total => 1h overtime!)
    current_clock["now"] = base_utc + timedelta(hours=10)
    r4 = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "saida",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": employee_selfie_b64,
            "overtime_mode": "hora_extra",
        },
    )
    assert r4.status_code == 201
    summary = r4.json()["summary"]
    assert summary["status"] == "concluido"
    assert summary["next_action"] is None
    assert summary["records_count"] == 4
    assert summary["worked_seconds"] == 9 * 3600
    assert summary["pause_seconds"] == 1 * 3600
    assert summary["overtime_seconds"] == 1 * 3600

    # Step 5: Any extra punch after journey completion is rejected with 400
    r5 = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": employee_selfie_b64,
        },
    )
    assert r5.status_code == 400
    assert "concluída" in r5.json()["detail"]

    today_resp = client.get("/api/records/today", headers=employee_headers)
    assert today_resp.status_code == 200
    assert today_resp.json()["status"] == "concluido"


def test_reject_out_of_order_and_duplicate(
    client: TestClient,
    employee_headers: dict[str, str],
    workplace: Workplace,
    employee_selfie_b64: str,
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
            "selfie_image_base64": employee_selfie_b64,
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
            "selfie_image_base64": employee_selfie_b64,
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
            "selfie_image_base64": employee_selfie_b64,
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
            "selfie_image_base64": employee_selfie_b64,
        },
    )
    assert r_skip.status_code == 400
    assert "Pausa" in r_skip.json()["detail"]


def test_block_outside_radius(
    client: TestClient,
    employee_headers: dict[str, str],
    workplace: Workplace,
    employee_selfie_b64: str,
):
    resp = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude + 0.005,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 15.0,
            "selfie_image_base64": employee_selfie_b64,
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
    employee_selfie_b64: str,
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
                "selfie_image_base64": employee_selfie_b64,
            },
        )
        assert resp.status_code == 422
        assert "Precisão do GPS insuficiente" in resp.json()["detail"]


def test_late_entry_requires_justification_and_allows_forgotten_punch(
    client: TestClient,
    employee_headers: dict[str, str],
    workplace: Workplace,
    employee_selfie_b64: str,
):
    # Late entry without justification (or < 5 chars) -> 422
    r_missing = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "pausa",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": employee_selfie_b64,
            "is_late_entry": True,
            "justification": "abc",
        },
    )
    assert r_missing.status_code == 422
    assert "justificativa" in r_missing.json()["detail"].lower()

    # Late entry with valid justification succeeds and stores justification + flag
    r_ok = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "pausa",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": employee_selfie_b64,
            "is_late_entry": True,
            "justification": "Esqueci de registrar a entrada mais cedo e bati agora.",
        },
    )
    assert r_ok.status_code == 201
    rec = r_ok.json()["record"]
    assert rec["is_late_entry"] is True
    assert rec["justification"] == "Esqueci de registrar a entrada mais cedo e bati agora."
    assert rec["record_type"] == "pausa"

    # Can also register the forgotten 'entrada' later with justification
    r_forgotten = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": employee_selfie_b64,
            "is_late_entry": True,
            "justification": "Regularizando entrada esquecida na manhã de hoje.",
        },
    )
    assert r_forgotten.status_code == 201
    assert r_forgotten.json()["record"]["record_type"] == "entrada"
