from collections.abc import Generator

from sqlalchemy import Engine, create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    """SQLAlchemy declarative base."""


def create_db_engine(database_url: str) -> Engine:
    connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    return create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)


def ensure_schema_columns(target_engine: Engine) -> None:
    """Idempotently add new columns when upgrading an existing SQLite/PostgreSQL schema."""
    dialect = target_engine.dialect.name
    ts_type = "TIMESTAMP WITH TIME ZONE" if dialect == "postgresql" else "DATETIME"
    bool_false = "FALSE" if dialect == "postgresql" else "0"
    bool_true = "TRUE" if dialect == "postgresql" else "1"

    migrations: dict[str, list[tuple[str, str]]] = {
        "users": [
            ("selfie_reference_b64", "TEXT"),
            ("selfie_descriptor", "TEXT"),
            ("selfie_enrolled_at", ts_type),
            ("daily_workload_minutes", "INTEGER NOT NULL DEFAULT 480"),
            ("overtime_mode", "VARCHAR(20) NOT NULL DEFAULT 'banco_horas'"),
            ("default_lunch_minutes", "INTEGER NOT NULL DEFAULT 60"),
            ("is_active", f"BOOLEAN NOT NULL DEFAULT {bool_true}"),
        ],
        "time_records": [
            ("selfie_verified", f"BOOLEAN NOT NULL DEFAULT {bool_false}"),
            ("selfie_similarity", "FLOAT"),
            ("planned_break_minutes", "INTEGER"),
            ("overtime_mode", "VARCHAR(20)"),
            ("is_late_entry", f"BOOLEAN NOT NULL DEFAULT {bool_false}"),
            ("justification", "TEXT"),
            ("informed_at", ts_type),
            ("approval_status", "VARCHAR(20) NOT NULL DEFAULT 'aprovado'"),
        ],
    }

    inspector = inspect(target_engine)
    existing_tables = set(inspector.get_table_names())

    with target_engine.begin() as conn:
        for table_name, columns in migrations.items():
            if table_name not in existing_tables:
                continue
            existing_cols = {col["name"] for col in inspector.get_columns(table_name)}
            for col_name, col_def in columns:
                if col_name not in existing_cols:
                    conn.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")
                    )


settings = get_settings()
engine = create_db_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
