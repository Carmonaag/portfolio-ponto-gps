import csv
import io
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.deps import get_current_user
from app.geo import format_distance_ptbr, haversine_distance_meters
from app.models import TimeRecord, User, Workplace
from app.schemas import (
    JourneySummaryOut,
    PunchCreateResponse,
    TimeRecordCreate,
    TimeRecordOut,
)
from app.selfie import (
    compare_selfie_descriptors,
    deserialize_descriptor,
    extract_selfie_profile,
)
from app.time_utils import (
    JOURNEY_SEQUENCE,
    RECORD_TYPE_LABELS,
    SAO_PAULO_TZ,
    aggregate_period_accounting,
    compute_daily_accounting,
    effective_timestamp,
    ensure_utc,
    server_now_utc,
    to_sao_paulo,
    today_sao_paulo,
)

router = APIRouter(prefix="/api/records", tags=["records"])

ALLOWED_HISTORY_DAYS = {7, 30, 90}
ALLOWED_FILTER_TYPES = {"todos", *JOURNEY_SEQUENCE}


def _build_today_summary(
    db: Session,
    user: User,
    target_date: date | None = None,
) -> JourneySummaryOut:
    now_utc = server_now_utc()
    today_sp = today_sao_paulo(now_utc)
    work_date = target_date or today_sp
    day_records = list(
        db.scalars(
            select(TimeRecord)
            .where(TimeRecord.user_id == user.id, TimeRecord.work_date == work_date)
            .order_by(TimeRecord.recorded_at.asc())
        ).all()
    )
    effective_now = now_utc
    if work_date < today_sp and day_records:
        effective_now = effective_timestamp(max(day_records, key=effective_timestamp))

    daily = compute_daily_accounting(
        day_records,
        daily_workload_minutes=user.daily_workload_minutes,
        default_overtime_mode=user.overtime_mode,
        default_lunch_minutes=user.default_lunch_minutes,
        now_utc=effective_now,
    )

    period_start = today_sp - timedelta(days=29)
    period_records = list(
        db.scalars(
            select(TimeRecord)
            .where(TimeRecord.user_id == user.id, TimeRecord.work_date >= period_start)
            .order_by(TimeRecord.recorded_at.asc())
        ).all()
    )
    period_acc = aggregate_period_accounting(
        period_records,
        daily_workload_minutes=user.daily_workload_minutes,
        default_overtime_mode=user.overtime_mode,
        default_lunch_minutes=user.default_lunch_minutes,
        now_utc=now_utc,
    )

    ordered_day_records = sorted(day_records, key=effective_timestamp)
    return JourneySummaryOut(
        work_date=work_date,
        status=daily["status"],
        next_action=daily["next_action"],
        worked_seconds=daily["worked_seconds"],
        pause_seconds=daily["pause_seconds"],
        expected_seconds=daily["expected_seconds"],
        overtime_seconds=daily["overtime_seconds"],
        bank_delta_seconds=daily["bank_delta_seconds"],
        cumulative_overtime_seconds=period_acc["total_overtime_seconds"],
        cumulative_bank_seconds=period_acc["bank_balance_seconds"],
        overtime_mode=daily["overtime_mode"],
        planned_break_minutes=daily["planned_break_minutes"],
        records_count=daily["records_count"],
        server_time=to_sao_paulo(now_utc),
        records=[TimeRecordOut.from_orm_record(rec) for rec in ordered_day_records],
    )


def _query_history_records(
    db: Session,
    user_id: int,
    days: int,
    record_type: str,
) -> list[TimeRecord]:
    if days not in ALLOWED_HISTORY_DAYS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Período inválido. Use 7, 30 ou 90 dias.",
        )
    if record_type not in ALLOWED_FILTER_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Tipo de registro inválido.",
        )

    today_sp = today_sao_paulo()
    start_date = today_sp - timedelta(days=days - 1)

    stmt = (
        select(TimeRecord)
        .where(TimeRecord.user_id == user_id, TimeRecord.work_date >= start_date)
        .order_by(TimeRecord.recorded_at.desc())
    )
    if record_type != "todos":
        stmt = stmt.where(TimeRecord.record_type == record_type)

    return list(db.scalars(stmt).all())


@router.get("/today", response_model=JourneySummaryOut)
def get_today_records(
    work_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _build_today_summary(db, current_user, target_date=work_date)


@router.post("", response_model=PunchCreateResponse, status_code=status.HTTP_201_CREATED)
def create_time_record(
    payload: TimeRecordCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    now_utc = server_now_utc()
    work_date = today_sao_paulo(now_utc)

    today_records = list(
        db.scalars(
            select(TimeRecord)
            .where(TimeRecord.user_id == current_user.id, TimeRecord.work_date == work_date)
            .order_by(TimeRecord.recorded_at.asc())
        ).all()
    )

    daily = compute_daily_accounting(
        today_records,
        daily_workload_minutes=current_user.daily_workload_minutes,
        default_overtime_mode=current_user.overtime_mode,
        default_lunch_minutes=current_user.default_lunch_minutes,
        now_utc=now_utc,
    )
    existing_types = {rec.record_type for rec in today_records}
    if len(existing_types) >= len(JOURNEY_SEQUENCE) or (
        not payload.is_late_entry and daily["next_action"] is None
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A jornada de hoje já foi concluída.",
        )

    if payload.record_type in existing_types:
        label = RECORD_TYPE_LABELS[payload.record_type]
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Registro de {label} já foi realizado hoje.",
        )

    cleaned_justification = payload.justification.strip() if payload.justification else None
    informed_at_utc: datetime | None = None
    if payload.is_late_entry:
        if not cleaned_justification or len(cleaned_justification) < 5:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=(
                    "Informe uma justificativa (mínimo 5 caracteres) "
                    "para registrar o ponto fora do horário."
                ),
            )
        if payload.informed_time:
            try:
                hour_str, min_str = payload.informed_time.split(":")
                hour, minute = int(hour_str), int(min_str)
                dt_sp = datetime(
                    work_date.year,
                    work_date.month,
                    work_date.day,
                    hour,
                    minute,
                    tzinfo=SAO_PAULO_TZ,
                )
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Horário informado inválido. Use o formato HH:MM.",
                ) from exc

            informed_at_utc = ensure_utc(dt_sp)
            if informed_at_utc > now_utc + timedelta(minutes=2):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="O horário informado não pode ser no futuro.",
                )
    else:
        expected = daily["next_action"]
        if payload.record_type != expected:
            expected_label = RECORD_TYPE_LABELS[expected]
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Etapa fora de ordem. Próximo registro esperado: {expected_label}.",
            )

    # Selfie enrollment & live verification
    if not current_user.selfie_descriptor:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="Cadastre sua primeira selfie antes de registrar o ponto.",
        )

    try:
        _, live_descriptor = extract_selfie_profile(payload.selfie_image_base64)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    ref_descriptor = deserialize_descriptor(current_user.selfie_descriptor)
    similarity = compare_selfie_descriptors(ref_descriptor, live_descriptor)
    if similarity < settings.SELFIE_MATCH_THRESHOLD:
        pct = round(similarity * 100)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Validação por selfie recusada (similaridade: {pct}%). "
                "Tire uma nova selfie em local bem iluminado."
            ),
        )

    linked_workplaces: list[Workplace] = list(current_user.workplaces)
    if not linked_workplaces:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Nenhum local de trabalho vinculado à sua conta. Procure o administrador.",
        )

    if payload.gps_accuracy_meters > settings.MAX_GPS_ACCURACY_METERS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Precisão do GPS insuficiente (±{round(payload.gps_accuracy_meters)} m). "
                f"Aguarde ou atualize a leitura para atingir até "
                f"±{round(settings.MAX_GPS_ACCURACY_METERS)} m."
            ),
        )

    if payload.workplace_id is not None:
        target = next((wp for wp in linked_workplaces if wp.id == payload.workplace_id), None)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Local de trabalho não está vinculado à sua conta.",
            )
        selected_wp = target
        distance_meters = haversine_distance_meters(
            payload.latitude, payload.longitude, target.latitude, target.longitude
        )
    else:
        distances = [
            (
                wp,
                haversine_distance_meters(
                    payload.latitude, payload.longitude, wp.latitude, wp.longitude
                ),
            )
            for wp in linked_workplaces
        ]
        selected_wp, distance_meters = min(distances, key=lambda item: item[1])

    if distance_meters > selected_wp.radius_meters:
        dist_fmt = format_distance_ptbr(distance_meters)
        radius_fmt = format_distance_ptbr(selected_wp.radius_meters)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Registro bloqueado: você está fora do raio permitido de "
                f"'{selected_wp.name}' (distância atual: {dist_fmt}; "
                f"raio permitido: {radius_fmt})."
            ),
        )

    chosen_break = payload.planned_break_minutes
    if chosen_break is None and payload.record_type == "pausa":
        chosen_break = current_user.default_lunch_minutes

    chosen_overtime_mode = payload.overtime_mode or current_user.overtime_mode

    record = TimeRecord(
        user_id=current_user.id,
        workplace_id=selected_wp.id,
        record_type=payload.record_type,
        recorded_at=now_utc,
        work_date=work_date,
        latitude=payload.latitude,
        longitude=payload.longitude,
        distance_meters=round(distance_meters, 2),
        gps_accuracy_meters=round(payload.gps_accuracy_meters, 2),
        within_radius=True,
        selfie_verified=True,
        selfie_similarity=round(similarity, 4),
        planned_break_minutes=chosen_break,
        overtime_mode=chosen_overtime_mode,
        is_late_entry=payload.is_late_entry,
        justification=cleaned_justification if cleaned_justification else None,
        informed_at=informed_at_utc,
        approval_status="pendente" if payload.is_late_entry else "aprovado",
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    updated_summary = _build_today_summary(db, current_user)
    label = RECORD_TYPE_LABELS[payload.record_type]
    return PunchCreateResponse(
        message=f"{label} registrada com sucesso em {selected_wp.name}.",
        record=TimeRecordOut.from_orm_record(record),
        summary=updated_summary,
    )


@router.get("/history", response_model=list[TimeRecordOut])
def get_history(
    days: int = Query(default=30),
    record_type: str = Query(default="todos"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    records = _query_history_records(db, current_user.id, days, record_type)
    return [TimeRecordOut.from_orm_record(rec) for rec in records]


@router.get("/export.csv")
def export_history_csv(
    days: int = Query(default=30),
    record_type: str = Query(default="todos"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    records = _query_history_records(db, current_user.id, days, record_type)

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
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
    )
    for rec in records:
        dt_sp = to_sao_paulo(rec.recorded_at)
        informed_sp = to_sao_paulo(rec.informed_at).strftime("%H:%M") if rec.informed_at else ""
        writer.writerow(
            [
                dt_sp.strftime("%d/%m/%Y"),
                dt_sp.strftime("%H:%M:%S"),
                RECORD_TYPE_LABELS.get(rec.record_type, rec.record_type),
                rec.workplace.name if rec.workplace else "",
                round(rec.distance_meters),
                round(rec.gps_accuracy_meters),
                "Sim" if rec.within_radius else "Não",
                "Sim" if rec.selfie_verified else "Não",
                rec.planned_break_minutes if rec.planned_break_minutes is not None else "",
                "Sim" if rec.is_late_entry else "Não",
                rec.justification or "",
                informed_sp,
                rec.approval_status or "aprovado",
            ]
        )

    csv_bytes = ("\ufeff" + buffer.getvalue()).encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="pontocerto-historico-{days}d.csv"'
        },
    )
