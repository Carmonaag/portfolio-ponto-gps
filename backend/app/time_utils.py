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


def compute_journey_summary(
    records: list[TimeRecord],
    now_utc: datetime | None = None,
) -> dict:
    """Derive current journey status, next expected action, worked and pause seconds."""
    ordered = sorted(records, key=lambda rec: ensure_utc(rec.recorded_at))
    by_type = {rec.record_type: ensure_utc(rec.recorded_at) for rec in ordered}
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

    entrada_at = by_type.get("entrada")
    pausa_at = by_type.get("pausa")
    volta_at = by_type.get("volta")
    saida_at = by_type.get("saida")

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
