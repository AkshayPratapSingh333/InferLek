from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.services.gemini import GeminiService
from app.services.vector_store import PineconeVectorStore

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)) -> dict:
    settings = get_settings()
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False

    gemini_configured = GeminiService().is_configured
    pinecone_configured = PineconeVectorStore().is_configured
    return {
        "status": "ok" if db_ok else "degraded",
        "app": settings.APP_NAME,
        "database": "connected" if db_ok else "error",
        "vector_db": "pinecone" if pinecone_configured else "local-fallback",
        "pinecone_configured": pinecone_configured,
        "pinecone_index": settings.PINECONE_INDEX_NAME,
        "gemini_configured": gemini_configured,
        "ingestion_mode": settings.INGESTION_MODE,
    }
