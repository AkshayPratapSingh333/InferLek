from pathlib import Path

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import get_current_user, get_owned_workspace
from app.db.session import get_db
from app.models.document import Document
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.workspace import (
    WorkspaceCreateRequest,
    WorkspaceResponse,
    WorkspaceUpdateRequest,
)
from app.services.audit import log_audit_event
from app.services.vector_store import PineconeVectorStore

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


def _workspace_stats(db: Session, workspace_id: str) -> tuple[int, int]:
    row = db.execute(
        select(
            func.count(Document.id),
            func.coalesce(func.sum(Document.file_size_bytes), 0),
        ).where(Document.workspace_id == workspace_id)
    ).one()
    return int(row[0] or 0), int(row[1] or 0)


def _to_workspace_response(db: Session, workspace: Workspace) -> WorkspaceResponse:
    doc_count, total_bytes = _workspace_stats(db, workspace.id)
    return WorkspaceResponse(
        id=workspace.id,
        owner_id=workspace.owner_id,
        name=workspace.name,
        description=workspace.description,
        document_count=doc_count,
        storage_bytes=total_bytes,
        created_at=workspace.created_at,
        updated_at=workspace.updated_at,
    )


@router.get("", response_model=list[WorkspaceResponse])
def list_workspaces(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WorkspaceResponse]:
    workspaces = db.scalars(
        select(Workspace).where(Workspace.owner_id == current_user.id).order_by(Workspace.updated_at.desc())
    ).all()
    return [_to_workspace_response(db, ws) for ws in workspaces]


@router.post("", response_model=WorkspaceResponse, status_code=status.HTTP_201_CREATED)
def create_workspace(
    payload: WorkspaceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    workspace = Workspace(
        owner_id=current_user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
    )
    db.add(workspace)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace.id,
        action="workspace.created",
        resource_type="workspace",
        resource_id=workspace.id,
        details={"name": workspace.name},
    )
    db.commit()
    db.refresh(workspace)
    return _to_workspace_response(db, workspace)


@router.get("/{workspace_id}", response_model=WorkspaceResponse)
def get_workspace(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    workspace = get_owned_workspace(workspace_id, current_user, db)
    return _to_workspace_response(db, workspace)


@router.patch("/{workspace_id}", response_model=WorkspaceResponse)
def update_workspace(
    workspace_id: str,
    payload: WorkspaceUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    workspace = get_owned_workspace(workspace_id, current_user, db)
    if payload.name is not None:
        workspace.name = payload.name.strip()
    if payload.description is not None:
        workspace.description = payload.description.strip()

    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace.id,
        action="workspace.updated",
        resource_type="workspace",
        resource_id=workspace.id,
    )
    db.commit()
    db.refresh(workspace)
    return _to_workspace_response(db, workspace)


@router.delete("/{workspace_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workspace(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    workspace = get_owned_workspace(workspace_id, current_user, db)

    # Remove Pinecone namespace and stored files securely before cascading DB deletion
    PineconeVectorStore().delete_workspace_namespace(workspace_id=workspace.id)
    docs = db.scalars(select(Document).where(Document.workspace_id == workspace.id)).all()
    for doc in docs:
        try:
            file_path = Path(doc.storage_path)
            if file_path.exists():
                file_path.unlink()
        except OSError:
            pass

    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace.id,
        action="workspace.deleted",
        resource_type="workspace",
        resource_id=workspace.id,
        details={"deleted_document_count": len(docs)},
    )
    db.delete(workspace)
    db.commit()
