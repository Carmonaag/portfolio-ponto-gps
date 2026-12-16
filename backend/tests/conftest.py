import base64
import io
from collections.abc import Generator
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.database import Base, get_db
from app.main import app
from app.models import User, Workplace
from app.security import create_access_token, hash_password
from app.selfie import extract_selfie_profile, serialize_descriptor


def make_test_selfie_b64(seed: int = 1) -> str:
    """Create a deterministic high-contrast synthetic portrait image for tests."""
    img = Image.new("RGB", (160, 160), (235, 240, 245) if seed % 2 else (25, 30, 45))
    draw = ImageDraw.Draw(img)

    if seed == 1:
        # Bright background, centered dark head & light inner circle
        draw.rectangle([0, 115, 160, 160], fill=(20, 90, 80))
        draw.ellipse([42, 22, 118, 108], fill=(180, 130, 105))
        draw.ellipse([58, 48, 70, 60], fill=(20, 20, 20))
        draw.ellipse([90, 48, 102, 60], fill=(20, 20, 20))
        draw.rectangle([66, 78, 94, 86], fill=(90, 30, 30))
    else:
        # Very different pattern (inverted diagonal blocks & stripes)
        draw.polygon([(0, 0), (160, 0), (0, 160)], fill=(245, 245, 245))
        draw.polygon([(160, 0), (160, 160), (0, 160)], fill=(15, 15, 20))
        draw.rectangle([10, 10, 60, 150], fill=(20, 40, 160))

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    db_file = tmp_path / "test_pontocerto.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def workplace(db_session: Session) -> Workplace:
    wp = Workplace(
        name="Escritório Central",
        latitude=-23.5613,
        longitude=-46.6565,
        radius_meters=100.0,
    )
    db_session.add(wp)
    db_session.commit()
    db_session.refresh(wp)
    return wp


@pytest.fixture()
def employee_selfie_b64() -> str:
    return make_test_selfie_b64(seed=1)


@pytest.fixture()
def employee_user(
    db_session: Session,
    workplace: Workplace,
    employee_selfie_b64: str,
) -> User:
    thumb_b64, descriptor = extract_selfie_profile(employee_selfie_b64)
    user = User(
        name="Ana Silva",
        email="ana.silva@pontocerto.demo",
        password_hash=hash_password("Ponto@123"),
        role="employee",
        selfie_reference_b64=thumb_b64,
        selfie_descriptor=serialize_descriptor(descriptor),
        selfie_enrolled_at=datetime.now(UTC),
        daily_workload_minutes=480,
        overtime_mode="banco_horas",
        default_lunch_minutes=60,
        workplaces=[workplace],
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def unenrolled_employee_user(db_session: Session, workplace: Workplace) -> User:
    user = User(
        name="Bruno Costa",
        email="bruno.costa@pontocerto.demo",
        password_hash=hash_password("Ponto@123"),
        role="employee",
        workplaces=[workplace],
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def admin_user(db_session: Session, workplace: Workplace) -> User:
    user = User(
        name="Mariana Souza",
        email="admin@pontocerto.demo",
        password_hash=hash_password("Admin@123"),
        role="admin",
        workplaces=[workplace],
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def employee_headers(employee_user: User) -> dict[str, str]:
    token = create_access_token(employee_user.id, employee_user.role)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def unenrolled_headers(unenrolled_employee_user: User) -> dict[str, str]:
    token = create_access_token(unenrolled_employee_user.id, unenrolled_employee_user.role)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def admin_headers(admin_user: User) -> dict[str, str]:
    token = create_access_token(admin_user.id, admin_user.role)
    return {"Authorization": f"Bearer {token}"}
