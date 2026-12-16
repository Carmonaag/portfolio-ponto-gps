from collections import defaultdict
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from app.models import TimeRecord

SAO_PAULO_TZ = ZoneInfo("America/Sao_Paulo")
JOURNEY_SEQUENCE = ("entrada", "pausa", "volta", "saida")

RECORD_TYPE_LABELS: dict[str, str] = {
    "entrada": "Entrada",
    "pausa": "Pausa",
    "volta": "Volta",
    "saida": "Saída",
}

OVERTIME_MODE_LABELS: dict[str, str] = {
    "banco_horas": "Banco de horas",
    "hora_extra": "Hora extra",
    "nenhum": "Sem compensação",
}


def server_now_utc() -> datetime:
    return datetime.now(UTC)


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def to_sao_paulo(dt: datetime) -> datetime:
    return ensure_utc(dt).astimezone(SAO_PAULO_TZ)


def today_sao_paulo(now_utc: datetime | None = None) -> date:
    current = ensure_utc(now_utc) if now_utc is not None else server_now_utc()
    return current.astimezone(SAO_PAULO_TZ).date()


def effective_timestamp(rec: TimeRecord) -> datetime:
    """Return the effective UTC timestamp (informed_at for late adjustments, else recorded_at)."""
    return ensure_utc(rec.informed_at or rec.recorded_at)


def compute_journey_summary(
    records: list[TimeRecord],
    now_utc: datetime | None = None,
) -> dict:
    """Derive current journey status, next expected action, worked and pause seconds."""
    ordered = sorted(records, key=effective_timestamp)
    by_type = {rec.record_type: effective_timestamp(rec) for rec in ordered}
    current = ensure_utc(now_utc) if now_utc is not None else server_now_utc()

    count = len(ordered)
    if count == 0:
        status = "aguardando_entrada"
        next_action: str | None = "entrada"
    elif "saida" in by_type:
        status = "concluido"
        next_action = None
    elif "volta" in by_type:
        status = "trabalhando"
        next_action = "saida"
    elif "pausa" in by_type:
        status = "em_pausa"
        next_action = "volta"
    else:
        status = "trabalhando"
        next_action = "pausa"

    worked_seconds = 0
    pause_seconds = 0

    active_by_type = {
        rec.record_type: effective_timestamp(rec)
        for rec in ordered
        if rec.approval_status != "rejeitado"
    }

    entrada_at = active_by_type.get("entrada")
    pausa_at = active_by_type.get("pausa")
    volta_at = active_by_type.get("volta")
    saida_at = active_by_type.get("saida")

    if entrada_at:
        first_leg_end = pausa_at or saida_at or current
        worked_seconds += max(0, int((first_leg_end - entrada_at).total_seconds()))

    if pausa_at:
        pause_end = volta_at or saida_at or current
        pause_seconds += max(0, int((pause_end - pausa_at).total_seconds()))

    if volta_at:
        second_leg_end = saida_at or current
        worked_seconds += max(0, int((second_leg_end - volta_at).total_seconds()))

    return {
        "status": status,
        "next_action": next_action,
        "worked_seconds": worked_seconds,
        "pause_seconds": pause_seconds,
        "records_count": count,
    }


def compute_daily_accounting(
    records: list[TimeRecord],
    daily_workload_minutes: int,
    default_overtime_mode: str,
    default_lunch_minutes: int = 60,
    now_utc: datetime | None = None,
) -> dict:
    """Compute worked/pause time, overtime, and time-bank delta for a single day."""
    journey = compute_journey_summary(records, now_utc=now_utc)
    expected_seconds = max(0, daily_workload_minutes * 60)

    ordered = sorted(records, key=effective_timestamp)
    chosen_mode = default_overtime_mode
    chosen_break = default_lunch_minutes

    for rec in ordered:
        if rec.overtime_mode:
            chosen_mode = rec.overtime_mode
        if rec.planned_break_minutes is not None:
            chosen_break = rec.planned_break_minutes

    worked = journey["worked_seconds"]
    diff = worked - expected_seconds

    overtime_seconds = 0
    bank_delta_seconds = 0

    if diff > 0:
        if chosen_mode == "hora_extra":
            overtime_seconds = diff
        elif chosen_mode == "banco_horas":
            bank_delta_seconds = diff
    elif diff < 0 and journey["status"] == "concluido" and chosen_mode == "banco_horas":
        bank_delta_seconds = diff

    return {
        **journey,
        "expected_seconds": expected_seconds,
        "overtime_seconds": overtime_seconds,
        "bank_delta_seconds": bank_delta_seconds,
        "overtime_mode": chosen_mode,
        "planned_break_minutes": chosen_break,
    }


def aggregate_period_accounting(
    records: list[TimeRecord],
    daily_workload_minutes: int,
    default_overtime_mode: str,
    default_lunch_minutes: int = 60,
    now_utc: datetime | None = None,
) -> dict:
    """Aggregate worked hours, pause, overtime, and time-bank balance across days."""
    by_date: dict[date, list[TimeRecord]] = defaultdict(list)
    for rec in records:
        by_date[rec.work_date].append(rec)

    daily_rows: list[dict] = []
    total_worked = 0
    total_pause = 0
    total_overtime = 0
    bank_balance = 0

    for work_date in sorted(by_date.keys(), reverse=True):
        day_records = sorted(by_date[work_date], key=lambda rec: ensure_utc(rec.recorded_at))
        accounting = compute_daily_accounting(
            day_records,
            daily_workload_minutes=daily_workload_minutes,
            default_overtime_mode=default_overtime_mode,
            default_lunch_minutes=default_lunch_minutes,
            now_utc=now_utc,
        )
        total_worked += accounting["worked_seconds"]
        total_pause += accounting["pause_seconds"]
        total_overtime += accounting["overtime_seconds"]
        bank_balance += accounting["bank_delta_seconds"]

        by_type = {rec.record_type: rec for rec in day_records}
        daily_rows.append(
            {
                "work_date": work_date,
                "records": day_records,
                "by_type": by_type,
                **accounting,
            }
        )

    return {
        "days_worked": len(by_date),
        "total_worked_seconds": total_worked,
        "total_pause_seconds": total_pause,
        "total_overtime_seconds": total_overtime,
        "bank_balance_seconds": bank_balance,
        "daily_rows": daily_rows,
    }


def format_duration_hhmm(seconds: int, signed: bool = False) -> str:
    sign = ""
    if signed:
        if seconds > 0:
            sign = "+"
        elif seconds < 0:
            sign = "-"
    abs_sec = abs(int(seconds))
    hours = abs_sec // 3600
    minutes = (abs_sec % 3600) // 60
    return f"{sign}{hours:02d}:{minutes:02d}"
