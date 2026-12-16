from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import User
from app.schemas import (
    LoginRequest,
    LoginResponse,
    SelfieEnrollRequest,
    SelfieEnrollResponse,
    UserOut,
    UserPreferencesUpdate,
)
from app.security import create_access_token, verify_password
from app.selfie import extract_selfie_profile, serialize_descriptor
from app.time_utils import server_now_utc, to_sao_paulo

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso desativado pelo administrador.",
        )

    token = create_access_token(user_id=user.id, role=user.role)
    return LoginResponse(
        access_token=token,
        user=UserOut.model_validate(user),
    )


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@router.post("/selfie/enroll", response_model=SelfieEnrollResponse)
def enroll_selfie(
    payload: SelfieEnrollRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.selfie_descriptor:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Sua selfie de referência já está cadastrada. "
                "Solicite ao administrador para redefinir."
            ),
        )

    try:
        thumb_b64, descriptor = extract_selfie_profile(payload.image_base64)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    enrolled_at = server_now_utc()
    current_user.selfie_reference_b64 = thumb_b64
    current_user.selfie_descriptor = serialize_descriptor(descriptor)
    current_user.selfie_enrolled_at = enrolled_at
    db.commit()
    db.refresh(current_user)

    return SelfieEnrollResponse(
        message="Selfie de referência cadastrada com sucesso.",
        enrolled_at=to_sao_paulo(enrolled_at),
        user=UserOut.model_validate(current_user),
    )


@router.patch("/preferences", response_model=UserOut)
def update_preferences(
    payload: UserPreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.default_lunch_minutes = payload.default_lunch_minutes
    current_user.overtime_mode = payload.overtime_mode
    db.commit()
    db.refresh(current_user)
    return UserOut.model_validate(current_user)


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    return {"message": f"Sessão de {current_user.name} encerrada com sucesso."}
