from __future__ import annotations

import logging
from pathlib import Path
import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models.document import Document, DocumentChunk
from app.services.audit import log_audit_event
from app.services.chunking import chunk_extracted_blocks
from app.services.gemini import GeminiService
from app.services.ingestion import extract_document
from app.services.vector_store import PineconeVectorStore

logger = logging.getLogger(__name__)


def process_document_by_id(
    document_id: str,
    db: Session | None = None,
    vector_store: PineconeVectorStore | None = None,
) -> None:
    """Extract, chunk, embed with Gemini, persist metadata in Postgres, and upsert vectors to Pinecone."""
    owns_session = db is None
    session = db or SessionLocal()
    settings = get_settings()
    vstore = vector_store or PineconeVectorStore()

    try:
        doc = session.get(Document, document_id)
        if doc is None:
            logger.warning("Document %s not found during ingestion", document_id)
            return

        doc.status = "processing"
        doc.error_message = None
        session.commit()

        file_path = settings.resolve_storage_path(doc.storage_path)
        if not file_path.exists():
            raise FileNotFoundError(f"Stored file missing at {file_path}")

        extraction = extract_document(file_path, doc.file_type)
        chunk_drafts = chunk_extracted_blocks(
            extraction.blocks,
            chunk_size=settings.CHUNK_SIZE_CHARS,
            chunk_overlap=settings.CHUNK_OVERLAP_CHARS,
        )

        # Clean up any prior chunks from both Pinecone and PostgreSQL if re-processing
        old_chunk_ids = list(
            session.scalars(select(DocumentChunk.id).where(DocumentChunk.document_id == doc.id)).all()
        )
        if old_chunk_ids:
            vstore.delete_ids(workspace_id=doc.workspace_id, chunk_ids=old_chunk_ids)
        session.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc.id))

        gemini = GeminiService()
        embeddings = gemini.embed_texts([c.content for c in chunk_drafts], task_type="RETRIEVAL_DOCUMENT")

        pinecone_records: list[dict] = []
        for draft, emb in zip(chunk_drafts, embeddings):
            chunk_id = str(uuid.uuid4())
            session.add(
                DocumentChunk(
                    id=chunk_id,
                    document_id=doc.id,
                    workspace_id=doc.workspace_id,
                    version_id=doc.version_id,
                    chunk_index=draft.chunk_index,
                    parent_chunk_id=draft.parent_chunk_id,
                    page_number=draft.page_number,
                    slide_number=draft.slide_number,
                    heading=draft.heading,
                    section_path=draft.section_path,
                    block_type=draft.block_type,
                    extraction_method=draft.extraction_method,
                    content=draft.content,
                    char_start=draft.char_start,
                    char_end=draft.char_end,
                    token_estimate=draft.token_estimate,
                    metadata_json=draft.metadata,
                    embedding=None if vstore.is_configured else emb,
                )
            )
            pinecone_records.append(
                {
                    "id": chunk_id,
                    "values": emb,
                    "document_id": doc.id,
                    "file_type": doc.file_type,
                    "chunk_index": draft.chunk_index,
                    "page_number": draft.page_number,
                    "slide_number": draft.slide_number,
                    "section_path": draft.section_path,
                    "heading": draft.heading,
                }
            )

        if vstore.is_configured and pinecone_records:
            vstore.upsert_chunks(workspace_id=doc.workspace_id, records=pinecone_records)

        doc.status = "ready"
        doc.page_count = extraction.page_count
        doc.chunk_count = len(chunk_drafts)
        doc.ocr_used = extraction.ocr_used
        doc.metadata_json = {**(doc.metadata_json or {}), **(extraction.metadata or {})}

        log_audit_event(
            session,
            user_id=doc.uploaded_by,
            workspace_id=doc.workspace_id,
            action="document.indexed",
            resource_type="document",
            resource_id=doc.id,
            details={
                "chunk_count": doc.chunk_count,
                "ocr_used": doc.ocr_used,
                "vector_store": "pinecone" if vstore.is_configured else "local-fallback",
            },
        )
        session.commit()
    except Exception as exc:
        logger.exception("Ingestion failed for document %s: %s", document_id, exc)
        session.rollback()
        doc = session.get(Document, document_id)
        if doc is not None:
            doc.status = "failed"
            doc.error_message = str(exc)[:1000]
            log_audit_event(
                session,
                user_id=doc.uploaded_by,
                workspace_id=doc.workspace_id,
                action="document.failed",
                resource_type="document",
                resource_id=doc.id,
                details={"error": doc.error_message},
            )
            session.commit()
    finally:
        if owns_session:
            session.close()
