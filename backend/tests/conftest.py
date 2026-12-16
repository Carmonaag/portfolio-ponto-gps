from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.database import Base, get_db
from app.main import app
from app.models import User, Workplace
from app.security import create_access_token, hash_password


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
def employee_user(db_session: Session, workplace: Workplace) -> User:
    user = User(
        name="Ana Silva",
        email="ana.silva@pontocerto.demo",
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
def admin_headers(admin_user: User) -> dict[str, str]:
    token = create_access_token(admin_user.id, admin_user.role)
    return {"Authorization": f"Bearer {token}"}
