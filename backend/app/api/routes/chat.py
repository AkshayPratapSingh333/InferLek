from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_current_user, get_owned_workspace
from app.db.session import get_db
from app.models.chat import ChatMessage, ChatSession
from app.models.user import User
from app.schemas.chat import (
    ChatMessageResponse,
    ChatSessionResponse,
    CitationRef,
    ClaimItem,
    ContradictionItem,
    QueryRequest,
    QueryResponse,
    VerificationSummary,
)
from app.services.audit import log_audit_event
from app.services.rag import execute_grounded_qa

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["chat"])


def _to_message_response(msg: ChatMessage) -> ChatMessageResponse:
    return ChatMessageResponse(
        id=msg.id,
        session_id=msg.session_id,
        role=msg.role,
        content=msg.content,
        mode=msg.mode,
        confidence=msg.confidence,
        abstained=msg.abstained,
        abstention_reason=msg.abstention_reason,
        citations=[CitationRef.model_validate(c) for c in (msg.citations_json or [])],
        claims=[ClaimItem.model_validate(c) for c in (msg.claims_json or [])],
        contradictions=[ContradictionItem.model_validate(c) for c in (msg.contradictions_json or [])],
        verification=VerificationSummary.model_validate(msg.verification_json or {}),
        model_used=msg.model_used,
        latency_ms=msg.latency_ms,
        created_at=msg.created_at,
    )


@router.get("/sessions", response_model=list[ChatSessionResponse])
def list_sessions(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ChatSessionResponse]:
    get_owned_workspace(workspace_id, current_user, db)
    sessions = db.scalars(
        select(ChatSession)
        .where(ChatSession.workspace_id == workspace_id, ChatSession.user_id == current_user.id)
        .order_by(ChatSession.updated_at.desc())
    ).all()
    return [ChatSessionResponse.model_validate(s) for s in sessions]


@router.get("/sessions/{session_id}/messages", response_model=list[ChatMessageResponse])
def list_session_messages(
    workspace_id: str,
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ChatMessageResponse]:
    get_owned_workspace(workspace_id, current_user, db)
    session = db.scalar(
        select(ChatSession).where(
            ChatSession.id == session_id,
            ChatSession.workspace_id == workspace_id,
            ChatSession.user_id == current_user.id,
        )
    )
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")

    messages = db.scalars(
        select(ChatMessage).where(ChatMessage.session_id == session.id).order_by(ChatMessage.created_at.asc())
    ).all()
    return [_to_message_response(m) for m in messages]


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    workspace_id: str,
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    get_owned_workspace(workspace_id, current_user, db)
    session = db.scalar(
        select(ChatSession).where(
            ChatSession.id == session_id,
            ChatSession.workspace_id == workspace_id,
            ChatSession.user_id == current_user.id,
        )
    )
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")
    db.delete(session)
    db.commit()


@router.post("/query", response_model=QueryResponse)
def query_workspace(
    workspace_id: str,
    payload: QueryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> QueryResponse:
    get_owned_workspace(workspace_id, current_user, db)

    session: ChatSession | None = None
    if payload.session_id:
        session = db.scalar(
            select(ChatSession).where(
                ChatSession.id == payload.session_id,
                ChatSession.workspace_id == workspace_id,
                ChatSession.user_id == current_user.id,
            )
        )
        if session is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")
    else:
        title = payload.question.strip()[:80]
        session = ChatSession(
            workspace_id=workspace_id,
            user_id=current_user.id,
            title=title or "Research Session",
        )
        db.add(session)
        db.flush()

    user_msg = ChatMessage(
        session_id=session.id,
        role="user",
        content=payload.question.strip(),
        mode=payload.mode,
    )
    db.add(user_msg)
    db.flush()

    rag_result = execute_grounded_qa(
        db,
        workspace_id=workspace_id,
        question=payload.question.strip(),
        mode=payload.mode,
        document_ids=payload.document_ids,
        file_types=payload.file_types,
        section_filter=payload.section_filter,
        top_k=payload.top_k,
    )

    assistant_msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=rag_result["answer"],
        mode=payload.mode,
        confidence=rag_result["confidence"],
        abstained=rag_result["abstained"],
        abstention_reason=rag_result["abstention_reason"],
        citations_json=rag_result["citations"],
        claims_json=rag_result["claims"],
        contradictions_json=rag_result["contradictions"],
        verification_json=rag_result["verification"],
        model_used=rag_result["model_used"],
        latency_ms=rag_result["latency_ms"],
    )
    db.add(assistant_msg)

    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace_id,
        action="workspace.queried",
        resource_type="chat_session",
        resource_id=session.id,
        details={
            "mode": payload.mode,
            "abstained": rag_result["abstained"],
            "resolved_citations": rag_result["verification"]["resolved_citations"],
            "latency_ms": rag_result["latency_ms"],
        },
    )
    db.commit()
    db.refresh(session)
    db.refresh(user_msg)
    db.refresh(assistant_msg)

    return QueryResponse(
        session=ChatSessionResponse.model_validate(session),
        user_message=_to_message_response(user_msg),
        assistant_message=_to_message_response(assistant_msg),
    )
