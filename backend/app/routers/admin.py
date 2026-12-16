from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import require_admin
from app.models import TimeRecord, User, Workplace
from app.schemas import (
    AdminRecordOut,
    AdminRecordReviewRequest,
    AdminTimesheetDayOut,
    AdminTimesheetResponse,
    AdminTimesheetUserSummaryOut,
    UserCreate,
    UserOut,
    UserScheduleUpdate,
    UserStatusUpdate,
    WorkplaceCreate,
    WorkplaceOut,
    WorkplaceUpdate,
)
from app.security import hash_password
from app.spreadsheet import build_admin_timesheet_workbook
from app.time_utils import (
    aggregate_period_accounting,
    effective_timestamp,
    to_sao_paulo,
    today_sao_paulo,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])
ALLOWED_TIMESHEET_DAYS = {7, 30, 90}


def _compute_admin_timesheet(
    db: Session,
    days: int,
    user_id: int | None,
) -> AdminTimesheetResponse:
    if days not in ALLOWED_TIMESHEET_DAYS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Período inválido. Use 7, 30 ou 90 dias.",
        )

    start_date = today_sao_paulo() - timedelta(days=days - 1)
    user_stmt = select(User).order_by(User.name)
    if user_id is not None:
        user_stmt = user_stmt.where(User.id == user_id)
    users = list(db.scalars(user_stmt).all())

    if user_id is not None and not users:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )

    rec_stmt = (
        select(TimeRecord)
        .options(selectinload(TimeRecord.workplace), selectinload(TimeRecord.user))
        .where(TimeRecord.work_date >= start_date)
        .order_by(TimeRecord.recorded_at.asc())
    )
    if user_id is not None:
        rec_stmt = rec_stmt.where(TimeRecord.user_id == user_id)
    all_records = list(db.scalars(rec_stmt).all())

    records_by_user: dict[int, list[TimeRecord]] = {u.id: [] for u in users}
    for rec in all_records:
        records_by_user.setdefault(rec.user_id, []).append(rec)

    user_summaries: list[AdminTimesheetUserSummaryOut] = []
    daily_rows: list[AdminTimesheetDayOut] = []

    for u in users:
        u_records = records_by_user.get(u.id, [])
        acc = aggregate_period_accounting(
            u_records,
            daily_workload_minutes=u.daily_workload_minutes,
            default_overtime_mode=u.overtime_mode,
            default_lunch_minutes=u.default_lunch_minutes,
        )
        user_summaries.append(
            AdminTimesheetUserSummaryOut(
                user_id=u.id,
                user_name=u.name,
                user_email=u.email,
                daily_workload_minutes=u.daily_workload_minutes,
                overtime_mode=u.overtime_mode,
                default_lunch_minutes=u.default_lunch_minutes,
                days_worked=acc["days_worked"],
                total_worked_seconds=acc["total_worked_seconds"],
                total_pause_seconds=acc["total_pause_seconds"],
                total_overtime_seconds=acc["total_overtime_seconds"],
                bank_balance_seconds=acc["bank_balance_seconds"],
            )
        )

        for day in acc["daily_rows"]:
            by_type = day["by_type"]
            first_rec = day["records"][0]
            wp_name = first_rec.workplace.name if first_rec.workplace else ""
            daily_rows.append(
                AdminTimesheetDayOut(
                    work_date=day["work_date"],
                    user_id=u.id,
                    user_name=u.name,
                    workplace_name=wp_name,
                    entrada_at=(
                        to_sao_paulo(effective_timestamp(by_type["entrada"]))
                        if "entrada" in by_type
                        else None
                    ),
                    pausa_at=(
                        to_sao_paulo(effective_timestamp(by_type["pausa"]))
                        if "pausa" in by_type
                        else None
                    ),
                    volta_at=(
                        to_sao_paulo(effective_timestamp(by_type["volta"]))
                        if "volta" in by_type
                        else None
                    ),
                    saida_at=(
                        to_sao_paulo(effective_timestamp(by_type["saida"]))
                        if "saida" in by_type
                        else None
                    ),
                    planned_break_minutes=day["planned_break_minutes"],
                    worked_seconds=day["worked_seconds"],
                    pause_seconds=day["pause_seconds"],
                    expected_seconds=day["expected_seconds"],
                    overtime_seconds=day["overtime_seconds"],
                    bank_delta_seconds=day["bank_delta_seconds"],
                    overtime_mode=day["overtime_mode"],
                    all_selfies_verified=all(r.selfie_verified for r in day["records"]),
                    has_late_entry=any(r.is_late_entry for r in day["records"]),
                    justifications=" | ".join(
                        f"{r.record_type.capitalize()}: {r.justification}"
                        for r in day["records"]
                        if r.justification
                    ),
                    pending_reviews=sum(
                        1 for r in day["records"] if r.approval_status == "pendente"
                    ),
                    rejected_reviews=sum(
                        1 for r in day["records"] if r.approval_status == "rejeitado"
                    ),
                )
            )

    daily_rows.sort(key=lambda row: (row.work_date, row.user_name), reverse=True)
    return AdminTimesheetResponse(days=days, users=user_summaries, daily_rows=daily_rows)


@router.get("/users", response_model=list[UserOut])
def list_users(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    users = db.scalars(select(User).order_by(User.name)).all()
    return [UserOut.model_validate(u) for u in users]


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um usuário cadastrado com este e-mail.",
        )

    workplaces: list[Workplace] = []
    if payload.workplace_ids:
        workplaces = list(
            db.scalars(select(Workplace).where(Workplace.id.in_(payload.workplace_ids))).all()
        )
        if len(workplaces) != len(set(payload.workplace_ids)):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Um ou mais locais de trabalho informados não existem.",
            )

    user = User(
        name=payload.name.strip(),
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        avatar_url=payload.avatar_url,
        daily_workload_minutes=payload.daily_workload_minutes,
        overtime_mode=payload.overtime_mode,
        default_lunch_minutes=payload.default_lunch_minutes,
        workplaces=workplaces,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.patch("/users/{user_id}/schedule", response_model=UserOut)
def update_user_schedule(
    user_id: int,
    payload: UserScheduleUpdate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )

    user.daily_workload_minutes = payload.daily_workload_minutes
    user.overtime_mode = payload.overtime_mode
    user.default_lunch_minutes = payload.default_lunch_minutes
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.delete("/users/{user_id}/selfie", response_model=UserOut)
def reset_user_selfie(
    user_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )

    user.selfie_reference_b64 = None
    user.selfie_descriptor = None
    user.selfie_enrolled_at = None
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.patch("/users/{user_id}/status", response_model=UserOut)
def update_user_status(
    user_id: int,
    payload: UserStatusUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user_id == admin.id and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Não é possível desativar o próprio acesso.",
        )

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )

    user.is_active = payload.is_active
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Não é possível remover a própria conta de administrador.",
        )

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )

    db.delete(user)
    db.commit()


@router.get("/workplaces", response_model=list[WorkplaceOut])
def list_all_workplaces(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    workplaces = db.scalars(select(Workplace).order_by(Workplace.name)).all()
    return [WorkplaceOut.model_validate(wp) for wp in workplaces]


@router.post("/workplaces", response_model=WorkplaceOut, status_code=status.HTTP_201_CREATED)
def create_workplace(
    payload: WorkplaceCreate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    workplace = Workplace(
        name=payload.name.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        radius_meters=payload.radius_meters,
    )
    db.add(workplace)
    db.commit()
    db.refresh(workplace)
    return WorkplaceOut.model_validate(workplace)


@router.put("/workplaces/{workplace_id}", response_model=WorkplaceOut)
def update_workplace(
    workplace_id: int,
    payload: WorkplaceUpdate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    workplace = db.get(Workplace, workplace_id)
    if workplace is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Local de trabalho não encontrado.",
        )

    workplace.name = payload.name.strip()
    workplace.latitude = payload.latitude
    workplace.longitude = payload.longitude
    workplace.radius_meters = payload.radius_meters
    db.commit()
    db.refresh(workplace)
    return WorkplaceOut.model_validate(workplace)


@router.delete("/workplaces/{workplace_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workplace(
    workplace_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    workplace = db.get(Workplace, workplace_id)
    if workplace is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Local de trabalho não encontrado.",
        )
    db.delete(workplace)
    db.commit()


@router.post("/users/{user_id}/workplaces/{workplace_id}", response_model=UserOut)
def link_user_workplace(
    user_id: int,
    workplace_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    workplace = db.get(Workplace, workplace_id)
    if user is None or workplace is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário ou local de trabalho não encontrado.",
        )

    if workplace not in user.workplaces:
        user.workplaces.append(workplace)
        db.commit()
        db.refresh(user)
    return UserOut.model_validate(user)


@router.delete("/users/{user_id}/workplaces/{workplace_id}", response_model=UserOut)
def unlink_user_workplace(
    user_id: int,
    workplace_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    workplace = db.get(Workplace, workplace_id)
    if user is None or workplace is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário ou local de trabalho não encontrado.",
        )

    if workplace in user.workplaces:
        user.workplaces.remove(workplace)
        db.commit()
        db.refresh(user)
    return UserOut.model_validate(user)


@router.get("/records", response_model=list[AdminRecordOut])
def list_team_records(
    limit: int = 50,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    bounded_limit = max(1, min(limit, 200))
    records = db.scalars(
        select(TimeRecord)
        .options(selectinload(TimeRecord.user), selectinload(TimeRecord.workplace))
        .order_by(TimeRecord.recorded_at.desc())
        .limit(bounded_limit)
    ).all()
    return [AdminRecordOut.from_orm_record(rec) for rec in records]


@router.patch("/records/{record_id}/review", response_model=AdminRecordOut)
def review_team_record(
    record_id: int,
    payload: AdminRecordReviewRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    record = db.scalar(
        select(TimeRecord)
        .options(selectinload(TimeRecord.user), selectinload(TimeRecord.workplace))
        .where(TimeRecord.id == record_id)
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Registro de ponto não encontrado.",
        )

    record.approval_status = payload.approval_status
    db.commit()
    db.refresh(record)
    return AdminRecordOut.from_orm_record(record)


@router.get("/timesheet", response_model=AdminTimesheetResponse)
def get_admin_timesheet(
    days: int = Query(default=30),
    user_id: int | None = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return _compute_admin_timesheet(db, days=days, user_id=user_id)


@router.get("/export.xlsx")
def export_admin_spreadsheet(
    days: int = Query(default=30),
    user_id: int | None = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    timesheet = _compute_admin_timesheet(db, days=days, user_id=user_id)
    xlsx_bytes = build_admin_timesheet_workbook(timesheet)
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="pontocerto-planilha-admin-{days}d.xlsx"'
        },
    )
