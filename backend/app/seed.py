from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User, Workplace
from app.security import hash_password


def seed_demo_data(db: Session) -> None:
    """Create initial demo workplace, admin, and employee idempotently."""
    workplace = db.scalar(select(Workplace).where(Workplace.name == "Escritório Central"))
    if workplace is None:
        workplace = Workplace(
            name="Escritório Central",
            latitude=-23.5613,
            longitude=-46.6565,
            radius_meters=100.0,
        )
        db.add(workplace)
        db.flush()

    admin = db.scalar(select(User).where(User.email == "admin@pontocerto.demo"))
    if admin is None:
        admin = User(
            name="Mariana Souza",
            email="admin@pontocerto.demo",
            password_hash=hash_password("Admin@123"),
            role="admin",
        )
        db.add(admin)
        db.flush()

    employee = db.scalar(select(User).where(User.email == "ana.silva@pontocerto.demo"))
    if employee is None:
        employee = User(
            name="Ana Silva",
            email="ana.silva@pontocerto.demo",
            password_hash=hash_password("Ponto@123"),
            role="employee",
        )
        db.add(employee)
        db.flush()

    if workplace not in admin.workplaces:
        admin.workplaces.append(workplace)
    if workplace not in employee.workplaces:
        employee.workplaces.append(workplace)

    db.commit()

