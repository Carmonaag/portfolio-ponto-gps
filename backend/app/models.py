from datetime import UTC, date, datetime
from typing import Literal

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Table,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

UserRole = Literal["employee", "admin"]
RecordType = Literal["entrada", "pausa", "volta", "saida"]
OvertimeMode = Literal["banco_horas", "hora_extra", "nenhum"]

user_workplaces = Table(
    "user_workplaces",
    Base.metadata,
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("workplace_id", ForeignKey("workplaces.id", ondelete="CASCADE"), primary_key=True),
)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="employee")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    selfie_reference_b64: Mapped[str | None] = mapped_column(Text, nullable=True)
    selfie_descriptor: Mapped[str | None] = mapped_column(Text, nullable=True)
    selfie_enrolled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    daily_workload_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=480)
    overtime_mode: Mapped[str] = mapped_column(
        String(20), nullable=False, default="banco_horas"
    )
    default_lunch_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )

    workplaces: Mapped[list["Workplace"]] = relationship(
        secondary=user_workplaces,
        back_populates="users",
        lazy="selectin",
    )
    records: Mapped[list["TimeRecord"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )

    @property
    def has_selfie_enrolled(self) -> bool:
        return bool(selfie_descriptor := self.selfie_descriptor) and len(selfie_descriptor) > 0


class Workplace(Base):
    __tablename__ = "workplaces"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    radius_meters: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )

    users: Mapped[list[User]] = relationship(
        secondary=user_workplaces,
        back_populates="workplaces",
    )
    records: Mapped[list["TimeRecord"]] = relationship(
        back_populates="workplace",
        cascade="all, delete-orphan",
    )


class TimeRecord(Base):
    __tablename__ = "time_records"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "work_date",
            "record_type",
            name="uq_user_work_date_record_type",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    workplace_id: Mapped[int] = mapped_column(
        ForeignKey("workplaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    record_type: Mapped[str] = mapped_column(String(20), nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    work_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    distance_meters: Mapped[float] = mapped_column(Float, nullable=False)
    gps_accuracy_meters: Mapped[float] = mapped_column(Float, nullable=False)
    within_radius: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    selfie_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    selfie_similarity: Mapped[float | None] = mapped_column(Float, nullable=True)
    planned_break_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    overtime_mode: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_late_entry: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    justification: Mapped[str | None] = mapped_column(Text, nullable=True)
    informed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    approval_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="aprovado"
    )

    user: Mapped[User] = relationship(back_populates="records")
    workplace: Mapped[Workplace] = relationship(back_populates="records", lazy="selectin")
