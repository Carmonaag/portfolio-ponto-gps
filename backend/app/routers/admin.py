from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import require_admin
from app.models import TimeRecord, User, Workplace
from app.schemas import (
    AdminRecordOut,
    UserCreate,
    UserOut,
    WorkplaceCreate,
    WorkplaceOut,
    WorkplaceUpdate,
)
from app.security import hash_password

router = APIRouter(prefix="/api/admin", tags=["admin"])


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
        workplaces=workplaces,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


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
