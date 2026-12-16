from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import User, Workplace
from app.schemas import WorkplaceOut

router = APIRouter(prefix="/api/workplaces", tags=["workplaces"])


@router.get("", response_model=list[WorkplaceOut])
def list_workplaces(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "admin":
        workplaces = db.scalars(select(Workplace).order_by(Workplace.name)).all()
    else:
        workplaces = sorted(current_user.workplaces, key=lambda w: w.name)
    return [WorkplaceOut.model_validate(wp) for wp in workplaces]

