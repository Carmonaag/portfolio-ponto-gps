import csv
import io
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import TimeRecord, User, Workplace
from app.time_utils import today_sao_paulo


def _seed_history(db: Session, user: User, workplace: Workplace) -> None:
    now_utc = datetime.now(UTC)
    offsets = [
        (0, "entrada"),
        (0, "pausa"),
        (10, "entrada"),
        (45, "entrada"),
        (80, "saida"),
    ]
    for days_ago, rec_type in offsets:
        dt = now_utc - timedelta(days=days_ago)
        rec = TimeRecord(
            user_id=user.id,
            workplace_id=workplace.id,
            record_type=rec_type,
            recorded_at=dt,
            work_date=today_sao_paulo(dt),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=14.2,
            gps_accuracy_meters=12.0,
            within_radius=True,
        )
        db.add(rec)
    db.commit()


def test_history_period_and_type_filters(
    client: TestClient,
    db_session: Session,
    employee_user: User,
    workplace: Workplace,
    employee_headers: dict[str, str],
):
    _seed_history(db_session, employee_user, workplace)

    r_7 = client.get("/api/records/history?days=7&record_type=todos", headers=employee_headers)
    assert r_7.status_code == 200
    assert len(r_7.json()) == 2

    r_30_entrada = client.get(
        "/api/records/history?days=30&record_type=entrada", headers=employee_headers
    )
    assert r_30_entrada.status_code == 200
    assert len(r_30_entrada.json()) == 2

    r_90 = client.get("/api/records/history?days=90&record_type=todos", headers=employee_headers)
    assert r_90.status_code == 200
    assert len(r_90.json()) == 5

    r_90_saida = client.get(
        "/api/records/history?days=90&record_type=saida", headers=employee_headers
    )
    assert r_90_saida.status_code == 200
    assert len(r_90_saida.json()) == 1

    r_invalid = client.get("/api/records/history?days=15", headers=employee_headers)
    assert r_invalid.status_code == 422


def test_export_csv_matches_filter_and_has_bom(
    client: TestClient,
    db_session: Session,
    employee_user: User,
    workplace: Workplace,
    employee_headers: dict[str, str],
):
    _seed_history(db_session, employee_user, workplace)

    resp = client.get(
        "/api/records/export.csv?days=30&record_type=entrada",
        headers=employee_headers,
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/csv")
    assert "pontocerto-historico-30d.csv" in resp.headers["content-disposition"]

    raw_bytes = resp.content
    assert raw_bytes.startswith(b"\xef\xbb\xbf")

    text = raw_bytes.decode("utf-8-sig")
    rows = list(csv.reader(io.StringIO(text)))
    assert rows[0] == [
        "Data",
        "Hora",
        "Tipo",
        "Local",
        "Distancia (m)",
        "Precisao GPS (m)",
        "Dentro do raio",
        "Selfie verificada",
        "Intervalo definido (min)",
        "Fora do horario",
        "Justificativa",
        "Horario informado",
        "Status revisao",
    ]
    assert len(rows) == 3  # header + 2 entrada rows within 30 days
    assert rows[1][2] == "Entrada"
    assert rows[1][3] == workplace.name
    assert rows[1][6] == "Sim"
