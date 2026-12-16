import io
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from openpyxl import load_workbook
from sqlalchemy.orm import Session

from app.models import TimeRecord, User, Workplace
from app.time_utils import today_sao_paulo


def test_overtime_bank_accounting_and_admin_xlsx_export(
    client: TestClient,
    db_session: Session,
    employee_user: User,
    workplace: Workplace,
    admin_headers: dict[str, str],
):
    now_utc = datetime(2026, 12, 16, 12, 0, 0, tzinfo=UTC)
    day_1 = now_utc - timedelta(days=2)  # 9h worked -> +1h banco_horas
    day_2 = now_utc - timedelta(days=1)  # 10h worked -> 2h hora_extra

    records = [
        # Day 1 (banco_horas): 09:00-12:00 (3h) + 13:00-19:00 (6h) = 9h worked (+1h bank)
        TimeRecord(
            user_id=employee_user.id,
            workplace_id=workplace.id,
            record_type="entrada",
            recorded_at=day_1,
            work_date=today_sao_paulo(day_1),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=5.0,
            gps_accuracy_meters=10.0,
            within_radius=True,
            selfie_verified=True,
            selfie_similarity=0.98,
            overtime_mode="banco_horas",
        ),
        TimeRecord(
            user_id=employee_user.id,
            workplace_id=workplace.id,
            record_type="pausa",
            recorded_at=day_1 + timedelta(hours=3),
            work_date=today_sao_paulo(day_1),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=5.0,
            gps_accuracy_meters=10.0,
            within_radius=True,
            selfie_verified=True,
            selfie_similarity=0.98,
            planned_break_minutes=60,
            overtime_mode="banco_horas",
        ),
        TimeRecord(
            user_id=employee_user.id,
            workplace_id=workplace.id,
            record_type="volta",
            recorded_at=day_1 + timedelta(hours=4),
            work_date=today_sao_paulo(day_1),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=5.0,
            gps_accuracy_meters=10.0,
            within_radius=True,
            selfie_verified=True,
            selfie_similarity=0.98,
            overtime_mode="banco_horas",
        ),
        TimeRecord(
            user_id=employee_user.id,
            workplace_id=workplace.id,
            record_type="saida",
            recorded_at=day_1 + timedelta(hours=10),
            work_date=today_sao_paulo(day_1),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=5.0,
            gps_accuracy_meters=10.0,
            within_radius=True,
            selfie_verified=True,
            selfie_similarity=0.98,
            overtime_mode="banco_horas",
        ),
        # Day 2 (hora_extra): 09:00-12:00 (3h) + 12:30-19:30 (7h) = 10h worked (2h overtime)
        TimeRecord(
            user_id=employee_user.id,
            workplace_id=workplace.id,
            record_type="entrada",
            recorded_at=day_2,
            work_date=today_sao_paulo(day_2),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=5.0,
            gps_accuracy_meters=10.0,
            within_radius=True,
            selfie_verified=True,
            selfie_similarity=0.96,
            overtime_mode="hora_extra",
        ),
        TimeRecord(
            user_id=employee_user.id,
            workplace_id=workplace.id,
            record_type="pausa",
            recorded_at=day_2 + timedelta(hours=3),
            work_date=today_sao_paulo(day_2),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=5.0,
            gps_accuracy_meters=10.0,
            within_radius=True,
            selfie_verified=True,
            selfie_similarity=0.96,
            planned_break_minutes=30,
            overtime_mode="hora_extra",
        ),
        TimeRecord(
            user_id=employee_user.id,
            workplace_id=workplace.id,
            record_type="volta",
            recorded_at=day_2 + timedelta(hours=3, minutes=30),
            work_date=today_sao_paulo(day_2),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=5.0,
            gps_accuracy_meters=10.0,
            within_radius=True,
            selfie_verified=True,
            selfie_similarity=0.96,
            overtime_mode="hora_extra",
        ),
        TimeRecord(
            user_id=employee_user.id,
            workplace_id=workplace.id,
            record_type="saida",
            recorded_at=day_2 + timedelta(hours=10, minutes=30),
            work_date=today_sao_paulo(day_2),
            latitude=workplace.latitude,
            longitude=workplace.longitude,
            distance_meters=5.0,
            gps_accuracy_meters=10.0,
            within_radius=True,
            selfie_verified=True,
            selfie_similarity=0.96,
            overtime_mode="hora_extra",
        ),
    ]
    db_session.add_all(records)
    db_session.commit()

    ts_resp = client.get(
        f"/api/admin/timesheet?days=30&user_id={employee_user.id}",
        headers=admin_headers,
    )
    assert ts_resp.status_code == 200
    ts_data = ts_resp.json()
    assert len(ts_data["users"]) == 1
    emp_summary = ts_data["users"][0]
    assert emp_summary["days_worked"] == 2
    assert emp_summary["total_worked_seconds"] == 19 * 3600
    assert emp_summary["total_pause_seconds"] == 90 * 60
    assert emp_summary["total_overtime_seconds"] == 2 * 3600
    assert emp_summary["bank_balance_seconds"] == 1 * 3600

    xlsx_resp = client.get(
        f"/api/admin/export.xlsx?days=30&user_id={employee_user.id}",
        headers=admin_headers,
    )
    assert xlsx_resp.status_code == 200
    assert "spreadsheetml" in xlsx_resp.headers["content-type"]

    wb = load_workbook(io.BytesIO(xlsx_resp.content))
    assert wb.sheetnames == ["Resumo por Funcionario", "Espelho Diario"]

    ws_summary = wb["Resumo por Funcionario"]
    assert ws_summary.cell(row=2, column=1).value == "Ana Silva"
    assert ws_summary.cell(row=2, column=9).value == "02:00"
    assert ws_summary.cell(row=2, column=10).value == "+01:00"

    ws_daily = wb["Espelho Diario"]
    assert ws_daily.max_row == 3  # header + 2 days
    assert ws_daily.cell(row=2, column=8).value == 30

