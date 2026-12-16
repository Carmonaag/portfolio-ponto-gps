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
    admin_headers: dict[str, str],
    workplace: Workplace,
    employee_selfie_b64: str,
    monkeypatch,
):
    # Fix server clock at 12:05 BRT (15:05 UTC)
    noon_utc = datetime(2026, 12, 16, 15, 5, 0, tzinfo=UTC)
    monkeypatch.setattr("app.routers.records.server_now_utc", lambda: noon_utc)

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

    # Future informed_time -> 422
    r_future = client.post(
        "/api/records",
        headers=employee_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": employee_selfie_b64,
            "is_late_entry": True,
            "informed_time": "23:50",
            "justification": "Tentativa com horário futuro.",
        },
    )
    assert r_future.status_code == 422

    # Punch 'pausa' at 12:05 BRT first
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
            "justification": "Esqueci de registrar a entrada mais cedo e bati pausa agora.",
        },
    )
    assert r_ok.status_code == 201
    rec = r_ok.json()["record"]
    assert rec["is_late_entry"] is True
    assert rec["approval_status"] == "pendente"
    assert rec["record_type"] == "pausa"

    # Regularize forgotten 'entrada' with informed_time=09:05 -> counts 3h worked!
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
            "informed_time": "09:05",
            "justification": "Regularizando entrada esquecida às 09:05.",
        },
    )
    assert r_forgotten.status_code == 201
    forgotten_data = r_forgotten.json()
    assert forgotten_data["record"]["record_type"] == "entrada"
    assert forgotten_data["record"]["informed_at"] is not None
    assert forgotten_data["summary"]["worked_seconds"] == 3 * 3600

    # Admin approves the late record
    review_resp = client.patch(
        f"/api/admin/records/{forgotten_data['record']['id']}/review",
        headers=admin_headers,
        json={"approval_status": "aprovado"},
    )
    assert review_resp.status_code == 200
    assert review_resp.json()["approval_status"] == "aprovado"

    # If Admin rejects it, its worked hours are excluded from accounting
    reject_resp = client.patch(
        f"/api/admin/records/{forgotten_data['record']['id']}/review",
        headers=admin_headers,
        json={"approval_status": "rejeitado"},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.json()["approval_status"] == "rejeitado"

    today_after_reject = client.get("/api/records/today", headers=employee_headers)
    assert today_after_reject.status_code == 200
    assert today_after_reject.json()["worked_seconds"] == 0


def test_query_records_by_specific_work_date(
    client: TestClient,
    db_session,
    employee_user,
    employee_headers: dict[str, str],
    workplace: Workplace,
):
    from app.models import TimeRecord
    from app.time_utils import today_sao_paulo

    yesterday_utc = datetime.now(UTC) - timedelta(days=1)
    y_date = today_sao_paulo(yesterday_utc)

    db_session.add_all(
        [
            TimeRecord(
                user_id=employee_user.id,
                workplace_id=workplace.id,
                record_type="entrada",
                recorded_at=yesterday_utc,
                work_date=y_date,
                latitude=workplace.latitude,
                longitude=workplace.longitude,
                distance_meters=5.0,
                gps_accuracy_meters=10.0,
                within_radius=True,
                selfie_verified=True,
            ),
            TimeRecord(
                user_id=employee_user.id,
                workplace_id=workplace.id,
                record_type="saida",
                recorded_at=yesterday_utc + timedelta(hours=4),
                work_date=y_date,
                latitude=workplace.latitude,
                longitude=workplace.longitude,
                distance_meters=5.0,
                gps_accuracy_meters=10.0,
                within_radius=True,
                selfie_verified=True,
            ),
        ]
    )
    db_session.commit()

    resp_y = client.get(
        f"/api/records/today?work_date={y_date.isoformat()}",
        headers=employee_headers,
    )
    assert resp_y.status_code == 200
    data_y = resp_y.json()
    assert data_y["work_date"] == y_date.isoformat()
    assert data_y["records_count"] == 2
    assert data_y["worked_seconds"] == 4 * 3600

    resp_today = client.get("/api/records/today", headers=employee_headers)
    assert resp_today.status_code == 200
    assert resp_today.json()["records_count"] == 0
