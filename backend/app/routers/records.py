import csv
import io
from datetime import timedelta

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
from app.time_utils import (
    JOURNEY_SEQUENCE,
    RECORD_TYPE_LABELS,
    compute_journey_summary,
    server_now_utc,
    to_sao_paulo,
    today_sao_paulo,
)

router = APIRouter(prefix="/api/records", tags=["records"])

ALLOWED_HISTORY_DAYS = {7, 30, 90}
ALLOWED_FILTER_TYPES = {"todos", *JOURNEY_SEQUENCE}


def _build_today_summary(db: Session, user_id: int) -> JourneySummaryOut:
    now_utc = server_now_utc()
    work_date = today_sao_paulo(now_utc)
    records = db.scalars(
        select(TimeRecord)
        .where(TimeRecord.user_id == user_id, TimeRecord.work_date == work_date)
        .order_by(TimeRecord.recorded_at.asc())
    ).all()
    summary = compute_journey_summary(list(records), now_utc=now_utc)
    return JourneySummaryOut(
        status=summary["status"],
        next_action=summary["next_action"],
        worked_seconds=summary["worked_seconds"],
        pause_seconds=summary["pause_seconds"],
        records_count=summary["records_count"],
        server_time=to_sao_paulo(now_utc),
        records=[TimeRecordOut.from_orm_record(rec) for rec in records],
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
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _build_today_summary(db, current_user.id)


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

    summary = compute_journey_summary(today_records, now_utc=now_utc)
    expected = summary["next_action"]
    if expected is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A jornada de hoje já foi concluída.",
        )

    existing_types = {rec.record_type for rec in today_records}
    if payload.record_type in existing_types:
        label = RECORD_TYPE_LABELS[payload.record_type]
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Registro de {label} já foi realizado hoje.",
        )

    if payload.record_type != expected:
        expected_label = RECORD_TYPE_LABELS[expected]
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Etapa fora de ordem. Próximo registro esperado: {expected_label}.",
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
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    updated_summary = _build_today_summary(db, current_user.id)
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
        ]
    )
    for rec in records:
        dt_sp = to_sao_paulo(rec.recorded_at)
        writer.writerow(
            [
                dt_sp.strftime("%d/%m/%Y"),
                dt_sp.strftime("%H:%M:%S"),
                RECORD_TYPE_LABELS.get(rec.record_type, rec.record_type),
                rec.workplace.name if rec.workplace else "",
                round(rec.distance_meters),
                round(rec.gps_accuracy_meters),
                "Sim" if rec.within_radius else "Não",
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
