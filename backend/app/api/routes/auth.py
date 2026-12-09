from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models.document import Document
from app.models.user import User
from app.schemas.auth import (
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserResponse,
)
from app.services.audit import log_audit_event

router = APIRouter(prefix="/auth", tags=["auth"])


def _user_storage_used(db: Session, user_id: str) -> int:
    total = db.scalar(
        select(func.coalesce(func.sum(Document.file_size_bytes), 0)).where(Document.uploaded_by == user_id)
    )
    return int(total or 0)


def _to_user_response(db: Session, user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        storage_quota_bytes=user.storage_quota_bytes,
        storage_used_bytes=_user_storage_used(db, user.id),
        created_at=user.created_at,
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    normalized_email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered.")

    user = User(
        email=normalized_email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.flush()

    log_audit_event(
        db,
        user_id=user.id,
        workspace_id=None,
        action="user.registered",
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=_to_user_response(db, user))


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    log_audit_event(
        db,
        user_id=user.id,
        workspace_id=None,
        action="user.login",
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()

    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=_to_user_response(db, user))


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    return _to_user_response(db, current_user)
