from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.time_utils import to_sao_paulo

UserRole = Literal["employee", "admin"]
RecordType = Literal["entrada", "pausa", "volta", "saida"]
JourneyStatus = Literal["aguardando_entrada", "trabalhando", "em_pausa", "concluido"]
OvertimeMode = Literal["banco_horas", "hora_extra", "nenhum"]
ApprovalStatus = Literal["aprovado", "pendente", "rejeitado"]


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
    daily_workload_minutes: int = Field(default=480, ge=60, le=720)
    overtime_mode: OvertimeMode = "banco_horas"
    default_lunch_minutes: int = Field(default=60, ge=15, le=240)


class UserScheduleUpdate(BaseModel):
    daily_workload_minutes: int = Field(..., ge=60, le=720)
    overtime_mode: OvertimeMode
    default_lunch_minutes: int = Field(..., ge=15, le=240)


class UserPreferencesUpdate(BaseModel):
    default_lunch_minutes: int = Field(..., ge=15, le=240)
    overtime_mode: Literal["banco_horas", "hora_extra"]


class UserStatusUpdate(BaseModel):
    is_active: bool


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role: UserRole
    is_active: bool = True
    avatar_url: str | None = None
    has_selfie_enrolled: bool = False
    selfie_enrolled_at: datetime | None = None
    daily_workload_minutes: int = 480
    overtime_mode: OvertimeMode = "banco_horas"
    default_lunch_minutes: int = 60
    workplaces: list[WorkplaceOut] = Field(default_factory=list)


class SelfieEnrollRequest(BaseModel):
    image_base64: str = Field(..., min_length=32)


class SelfieEnrollResponse(BaseModel):
    message: str
    enrolled_at: datetime
    user: UserOut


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
    selfie_image_base64: str = Field(..., min_length=32)
    planned_break_minutes: int | None = Field(default=None, ge=15, le=240)
    overtime_mode: OvertimeMode | None = None
    is_late_entry: bool = False
    justification: str | None = Field(default=None, max_length=500)
    informed_time: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")


class TimeRecordOut(BaseModel):
    id: int
    user_id: int
    workplace_id: int
    workplace_name: str
    record_type: RecordType
    recorded_at: datetime
    informed_at: datetime | None = None
    effective_at: datetime
    work_date: date
    latitude: float
    longitude: float
    distance_meters: float
    gps_accuracy_meters: float
    within_radius: bool
    selfie_verified: bool = False
    selfie_similarity: float | None = None
    planned_break_minutes: int | None = None
    overtime_mode: OvertimeMode | None = None
    is_late_entry: bool = False
    justification: str | None = None
    approval_status: ApprovalStatus = "aprovado"

    @classmethod
    def from_orm_record(cls, rec) -> "TimeRecordOut":
        eff = rec.informed_at or rec.recorded_at
        return cls(
            id=rec.id,
            user_id=rec.user_id,
            workplace_id=rec.workplace_id,
            workplace_name=rec.workplace.name if rec.workplace else "",
            record_type=rec.record_type,
            recorded_at=to_sao_paulo(rec.recorded_at),
            informed_at=to_sao_paulo(rec.informed_at) if rec.informed_at else None,
            effective_at=to_sao_paulo(eff),
            work_date=rec.work_date,
            latitude=rec.latitude,
            longitude=rec.longitude,
            distance_meters=rec.distance_meters,
            gps_accuracy_meters=rec.gps_accuracy_meters,
            within_radius=rec.within_radius,
            selfie_verified=bool(rec.selfie_verified),
            selfie_similarity=rec.selfie_similarity,
            planned_break_minutes=rec.planned_break_minutes,
            overtime_mode=rec.overtime_mode,
            is_late_entry=bool(rec.is_late_entry),
            justification=rec.justification,
            approval_status=rec.approval_status or "aprovado",
        )


class JourneySummaryOut(BaseModel):
    work_date: date
    status: JourneyStatus
    next_action: RecordType | None
    worked_seconds: int
    pause_seconds: int
    expected_seconds: int
    overtime_seconds: int
    bank_delta_seconds: int
    cumulative_overtime_seconds: int
    cumulative_bank_seconds: int
    overtime_mode: OvertimeMode
    planned_break_minutes: int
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
        eff = rec.informed_at or rec.recorded_at
        return cls(
            id=rec.id,
            user_id=rec.user_id,
            user_name=rec.user.name if rec.user else "",
            user_email=rec.user.email if rec.user else "",
            workplace_id=rec.workplace_id,
            workplace_name=rec.workplace.name if rec.workplace else "",
            record_type=rec.record_type,
            recorded_at=to_sao_paulo(rec.recorded_at),
            informed_at=to_sao_paulo(rec.informed_at) if rec.informed_at else None,
            effective_at=to_sao_paulo(eff),
            work_date=rec.work_date,
            latitude=rec.latitude,
            longitude=rec.longitude,
            distance_meters=rec.distance_meters,
            gps_accuracy_meters=rec.gps_accuracy_meters,
            within_radius=rec.within_radius,
            selfie_verified=bool(rec.selfie_verified),
            selfie_similarity=rec.selfie_similarity,
            planned_break_minutes=rec.planned_break_minutes,
            overtime_mode=rec.overtime_mode,
            is_late_entry=bool(rec.is_late_entry),
            justification=rec.justification,
            approval_status=rec.approval_status or "aprovado",
        )


class AdminRecordReviewRequest(BaseModel):
    approval_status: Literal["aprovado", "rejeitado"]


class AdminTimesheetUserSummaryOut(BaseModel):
    user_id: int
    user_name: str
    user_email: str
    daily_workload_minutes: int
    overtime_mode: OvertimeMode
    default_lunch_minutes: int
    days_worked: int
    total_worked_seconds: int
    total_pause_seconds: int
    total_overtime_seconds: int
    bank_balance_seconds: int


class AdminTimesheetDayOut(BaseModel):
    work_date: date
    user_id: int
    user_name: str
    workplace_name: str
    entrada_at: datetime | None = None
    pausa_at: datetime | None = None
    volta_at: datetime | None = None
    saida_at: datetime | None = None
    planned_break_minutes: int
    worked_seconds: int
    pause_seconds: int
    expected_seconds: int
    overtime_seconds: int
    bank_delta_seconds: int
    overtime_mode: OvertimeMode
    all_selfies_verified: bool
    has_late_entry: bool = False
    justifications: str = ""
    pending_reviews: int = 0
    rejected_reviews: int = 0


class AdminTimesheetResponse(BaseModel):
    days: int
    users: list[AdminTimesheetUserSummaryOut]
    daily_rows: list[AdminTimesheetDayOut]
