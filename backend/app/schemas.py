from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.time_utils import to_sao_paulo

UserRole = Literal["employee", "admin"]
RecordType = Literal["entrada", "pausa", "volta", "saida"]
JourneyStatus = Literal["aguardando_entrada", "trabalhando", "em_pausa", "concluido"]


class WorkplaceBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    radius_meters: float = Field(..., gt=0.0, le=50_000.0)


class WorkplaceCreate(WorkplaceBase):
    pass


class WorkplaceUpdate(WorkplaceBase):
    pass


class WorkplaceOut(WorkplaceBase):
    model_config = ConfigDict(from_attributes=True)

    id: int


class UserBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    role: UserRole = "employee"
    avatar_url: str | None = Field(default=None, max_length=500)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@", 1)[-1]:
            raise ValueError("E-mail inválido.")
        return cleaned


class UserCreate(UserBase):
    password: str = Field(..., min_length=6, max_length=128)
    workplace_ids: list[int] = Field(default_factory=list)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role: UserRole
    avatar_url: str | None = None
    workplaces: list[WorkplaceOut] = Field(default_factory=list)


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class TimeRecordCreate(BaseModel):
    record_type: RecordType
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    gps_accuracy_meters: float = Field(..., gt=0.0)
    workplace_id: int | None = None


class TimeRecordOut(BaseModel):
    id: int
    user_id: int
    workplace_id: int
    workplace_name: str
    record_type: RecordType
    recorded_at: datetime
    work_date: date
    latitude: float
    longitude: float
    distance_meters: float
    gps_accuracy_meters: float
    within_radius: bool

    @classmethod
    def from_orm_record(cls, rec) -> "TimeRecordOut":
        return cls(
            id=rec.id,
            user_id=rec.user_id,
            workplace_id=rec.workplace_id,
            workplace_name=rec.workplace.name if rec.workplace else "",
            record_type=rec.record_type,
            recorded_at=to_sao_paulo(rec.recorded_at),
            work_date=rec.work_date,
            latitude=rec.latitude,
            longitude=rec.longitude,
            distance_meters=rec.distance_meters,
            gps_accuracy_meters=rec.gps_accuracy_meters,
            within_radius=rec.within_radius,
        )


class JourneySummaryOut(BaseModel):
    status: JourneyStatus
    next_action: RecordType | None
    worked_seconds: int
    pause_seconds: int
    records_count: int
    server_time: datetime
    records: list[TimeRecordOut]


class PunchCreateResponse(BaseModel):
    message: str
    record: TimeRecordOut
    summary: JourneySummaryOut


class AdminRecordOut(TimeRecordOut):
    user_name: str
    user_email: str

    @classmethod
    def from_orm_record(cls, rec) -> "AdminRecordOut":
        return cls(
            id=rec.id,
            user_id=rec.user_id,
            user_name=rec.user.name if rec.user else "",
            user_email=rec.user.email if rec.user else "",
            workplace_id=rec.workplace_id,
            workplace_name=rec.workplace.name if rec.workplace else "",
            record_type=rec.record_type,
            recorded_at=to_sao_paulo(rec.recorded_at),
            work_date=rec.work_date,
            latitude=rec.latitude,
            longitude=rec.longitude,
            distance_meters=rec.distance_meters,
            gps_accuracy_meters=rec.gps_accuracy_meters,
            within_radius=rec.within_radius,
        )
