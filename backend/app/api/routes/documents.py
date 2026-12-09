import hashlib
import logging
from pathlib import Path
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_current_user, get_owned_workspace
from app.db.session import get_db
from app.models.document import Document, DocumentChunk
from app.models.user import User
from app.schemas.document import DocumentChunkResponse, DocumentResponse
from app.services.audit import log_audit_event
from app.services.ingestion import validate_upload_file
from app.services.ingestion_pipeline import process_document_by_id
from app.services.vector_store import PineconeVectorStore
from app.worker.celery_app import process_document_task

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/workspaces/{workspace_id}/documents", tags=["documents"])


def _get_document_or_404(db: Session, workspace_id: str, document_id: str) -> Document:
    doc = db.scalar(
        select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id)
    )
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    return doc


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[DocumentResponse]:
    get_owned_workspace(workspace_id, current_user, db)
    docs = db.scalars(
        select(Document).where(Document.workspace_id == workspace_id).order_by(Document.created_at.desc())
    ).all()
    return [DocumentResponse.model_validate(d) for d in docs]


@router.post("", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    workspace_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    get_owned_workspace(workspace_id, current_user, db)
    settings = get_settings()

    raw_bytes = await file.read()
    safe_name = Path(file.filename or "document").name
    file_type, mime_type = validate_upload_file(
        safe_name,
        file.content_type,
        raw_bytes,
        settings.MAX_UPLOAD_FILE_BYTES,
    )

    used_bytes = int(
        db.scalar(select(func.coalesce(func.sum(Document.file_size_bytes), 0)).where(Document.uploaded_by == current_user.id))
        or 0
    )
    if used_bytes + len(raw_bytes) > current_user.storage_quota_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="User storage quota exceeded. Delete unused documents before uploading.",
        )

    doc_id = str(uuid.uuid4())
    ws_dir = settings.upload_path / workspace_id
    ws_dir.mkdir(parents=True, exist_ok=True)
    ext = Path(safe_name).suffix.lower()
    storage_path = ws_dir / f"{doc_id}{ext}"
    storage_path.write_bytes(raw_bytes)

    content_hash = hashlib.sha256(raw_bytes).hexdigest()
    doc = Document(
        id=doc_id,
        workspace_id=workspace_id,
        uploaded_by=current_user.id,
        original_filename=safe_name,
        mime_type=mime_type,
        file_type=file_type,
        file_size_bytes=len(raw_bytes),
        content_hash=content_hash,
        storage_path=str(storage_path),
        status="pending",
    )
    db.add(doc)
    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace_id,
        action="document.uploaded",
        resource_type="document",
        resource_id=doc.id,
        details={"filename": safe_name, "file_type": file_type, "size_bytes": len(raw_bytes)},
    )
    db.commit()
    db.refresh(doc)

    if settings.INGESTION_MODE == "celery":
        try:
            process_document_task.delay(doc.id)
        except Exception as exc:
            logger.warning("Celery dispatch failed (%s); falling back to inline background task.", exc)
            background_tasks.add_task(process_document_by_id, doc.id)
    else:
        background_tasks.add_task(process_document_by_id, doc.id)

    return DocumentResponse.model_validate(doc)


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(
    workspace_id: str,
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    get_owned_workspace(workspace_id, current_user, db)
    doc = _get_document_or_404(db, workspace_id, document_id)
    return DocumentResponse.model_validate(doc)


@router.get("/{document_id}/chunks", response_model=list[DocumentChunkResponse])
def get_document_chunks(
    workspace_id: str,
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[DocumentChunkResponse]:
    get_owned_workspace(workspace_id, current_user, db)
    _get_document_or_404(db, workspace_id, document_id)
    chunks = db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document_id, DocumentChunk.workspace_id == workspace_id)
        .order_by(DocumentChunk.chunk_index.asc())
    ).all()
    return [DocumentChunkResponse.model_validate(c) for c in chunks]


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    workspace_id: str,
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    get_owned_workspace(workspace_id, current_user, db)
    doc = _get_document_or_404(db, workspace_id, document_id)

    chunk_ids = list(
        db.scalars(select(DocumentChunk.id).where(DocumentChunk.document_id == doc.id)).all()
    )
    if chunk_ids:
        PineconeVectorStore().delete_ids(workspace_id=workspace_id, chunk_ids=chunk_ids)

    storage_path = get_settings().resolve_storage_path(doc.storage_path)
    if storage_path.exists():
        storage_path.unlink()

    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace_id,
        action="document.deleted",
        resource_type="document",
        resource_id=doc.id,
        details={"filename": doc.original_filename},
    )
    db.delete(doc)
    db.commit()
