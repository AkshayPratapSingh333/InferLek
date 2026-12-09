from __future__ import annotations

from io import BytesIO
import re

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from pptx import Presentation
from pptx.util import Pt

from app.core.security import get_current_user, get_owned_workspace
from app.db.session import get_db
from app.models.artifact import ResearchArtifact
from app.models.chat import ChatMessage, ChatSession
from app.models.user import User
from app.schemas.artifacts import (
    ArtifactResponse,
    ArtifactStateUpdate,
    GenerateArtifactRequest,
    GenerateArtifactResponse,
)
from app.schemas.chat import (
    ChatMessageResponse,
    ChatSessionResponse,
    CitationRef,
    ClaimItem,
    ContradictionItem,
    VerificationSummary,
)
from app.services.artifacts import (
    ArtifactGenerationError,
    InsufficientArtifactEvidence,
    generate_artifact,
)
from app.services.audit import log_audit_event

router = APIRouter(prefix="/workspaces/{workspace_id}/artifacts", tags=["artifacts"])


def _get_artifact_or_404(
    db: Session,
    workspace_id: str,
    artifact_id: str,
    user_id: str,
) -> ResearchArtifact:
    artifact = db.scalar(
        select(ResearchArtifact).where(
            ResearchArtifact.id == artifact_id,
            ResearchArtifact.workspace_id == workspace_id,
            ResearchArtifact.created_by == user_id,
        )
    )
    if artifact is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Artifact not found.")
    return artifact


def _to_response(artifact: ResearchArtifact) -> ArtifactResponse:
    return ArtifactResponse(
        id=artifact.id,
        workspace_id=artifact.workspace_id,
        session_id=artifact.session_id,
        artifact_type=artifact.artifact_type,
        title=artifact.title,
        payload=artifact.payload_json,
        citations=[CitationRef.model_validate(item) for item in artifact.citations_json],
        source_document_ids=artifact.source_document_ids_json,
        state=artifact.state_json,
        model_used=artifact.model_used,
        latency_ms=artifact.latency_ms,
        created_at=artifact.created_at,
        updated_at=artifact.updated_at,
    )


def _to_chat_response(message: ChatMessage) -> ChatMessageResponse:
    return ChatMessageResponse(
        id=message.id,
        session_id=message.session_id,
        role=message.role,
        content=message.content,
        mode=message.mode,
        confidence=message.confidence,
        abstained=message.abstained,
        abstention_reason=message.abstention_reason,
        citations=[CitationRef.model_validate(item) for item in (message.citations_json or [])],
        claims=[ClaimItem.model_validate(item) for item in (message.claims_json or [])],
        contradictions=[
            ContradictionItem.model_validate(item) for item in (message.contradictions_json or [])
        ],
        verification=VerificationSummary.model_validate(message.verification_json or {}),
        model_used=message.model_used,
        latency_ms=message.latency_ms,
        created_at=message.created_at,
    )


def _assistant_summary(artifact_type: str, payload: dict) -> str:
    title = str(payload.get("title") or artifact_type.title())
    counts = {
        "mindmap": f"{len(payload.get('nodes', []))} concepts",
        "quiz": f"{len(payload.get('questions', []))} questions",
        "flashcards": f"{len(payload.get('cards', []))} flashcards",
        "slides": f"{len(payload.get('slides', []))} slides",
        "report": f"{len(payload.get('sections', []))} sections",
        "infographic": f"{len(payload.get('metrics', []))} metrics",
        "readme": "architecture diagram",
    }
    return f"Created **{title}** ({counts.get(artifact_type, 'artifact')}) from the selected workspace evidence."


def _validate_artifact_state(artifact: ResearchArtifact, state: dict) -> None:
    allowed_keys = {
        "quiz": {"answers", "checked"},
        "flashcards": {"flashcardIndex", "revealed", "reviewedCardIds"},
        "slides": {"slideIndex"},
    }.get(artifact.artifact_type, set())
    if set(state) - allowed_keys:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid progress fields for this artifact.")

    payload = artifact.payload_json
    if artifact.artifact_type == "quiz":
        answers = state.get("answers", {})
        if not isinstance(answers, dict):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Quiz answers must be an object.")
        questions = {str(item["id"]): item for item in payload.get("questions", [])}
        for question_id, answer_index in answers.items():
            if (
                question_id not in questions
                or type(answer_index) is not int
                or answer_index < 0
                or answer_index >= len(questions[question_id]["options"])
            ):
                raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Quiz progress contains an invalid answer.")
        if "checked" in state and type(state["checked"]) is not bool:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Quiz checked state must be a boolean.")
    elif artifact.artifact_type == "flashcards":
        index = state.get("flashcardIndex", 0)
        cards = payload.get("cards", [])
        if type(index) is not int or index < 0 or index >= len(cards):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Flashcard position is out of range.")
        if "revealed" in state and type(state["revealed"]) is not bool:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Flashcard reveal state must be a boolean.")
        reviewed = state.get("reviewedCardIds", [])
        valid_ids = {str(card["id"]) for card in cards}
        if not isinstance(reviewed, list) or any(not isinstance(item, str) or item not in valid_ids for item in reviewed):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Flashcard progress contains an invalid card.")
    elif artifact.artifact_type == "slides":
        index = state.get("slideIndex", 0)
        if type(index) is not int or index < 0 or index >= len(payload.get("slides", [])):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Slide position is out of range.")


def _create_pptx(artifact: ResearchArtifact) -> bytes:
    if artifact.artifact_type != "slides":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only slide artifacts can be exported as PPTX.")

    presentation = Presentation()
    presentation.core_properties.title = artifact.title
    presentation.core_properties.subject = "Evidence-grounded presentation"
    payload = artifact.payload_json

    for slide_data in payload.get("slides", []):
        slide = presentation.slides.add_slide(presentation.slide_layouts[1])
        slide.shapes.title.text = str(slide_data.get("title", ""))
        body = slide.placeholders[1].text_frame
        body.clear()
        for index, bullet in enumerate(slide_data.get("bullets", [])):
            paragraph = body.paragraphs[0] if index == 0 else body.add_paragraph()
            paragraph.text = str(bullet)
            paragraph.level = 0
            paragraph.font.size = Pt(24)
        notes = slide_data.get("speaker_notes", "")
        citation_ids = slide_data.get("citation_ids", [])
        if notes or citation_ids:
            notes_frame = slide.notes_slide.notes_text_frame
            notes_frame.text = str(notes)
            if citation_ids:
                notes_frame.text += "\n\nSources: " + ", ".join(str(item) for item in citation_ids)

    output = BytesIO()
    presentation.save(output)
    return output.getvalue()


@router.get("", response_model=list[ArtifactResponse])
def list_artifacts(
    workspace_id: str,
    session_id: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ArtifactResponse]:
    get_owned_workspace(workspace_id, current_user, db)
    stmt = select(ResearchArtifact).where(
        ResearchArtifact.workspace_id == workspace_id,
        ResearchArtifact.created_by == current_user.id,
    )
    if session_id:
        stmt = stmt.where(ResearchArtifact.session_id == session_id)
    artifacts = db.scalars(stmt.order_by(ResearchArtifact.updated_at.desc()).limit(100)).all()
    return [_to_response(artifact) for artifact in artifacts]


@router.post("", response_model=GenerateArtifactResponse, status_code=status.HTTP_201_CREATED)
def create_artifact(
    workspace_id: str,
    payload: GenerateArtifactRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GenerateArtifactResponse:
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

    try:
        generated = generate_artifact(
            db,
            workspace_id=workspace_id,
            artifact_type=payload.artifact_type,
            document_ids=payload.document_ids,
            top_k=payload.top_k,
            additional_instructions=payload.question,
        )
    except InsufficientArtifactEvidence as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    except ArtifactGenerationError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    content = generated.payload.model_dump(mode="json")
    title = str(content["title"])
    if session is None:
        session = ChatSession(
            workspace_id=workspace_id,
            user_id=current_user.id,
            title=f"{payload.artifact_type.title()}: {title}"[:255],
        )
        db.add(session)
        db.flush()

    user_text = payload.question or f"Create a {payload.artifact_type} from the selected sources."
    user_message = ChatMessage(
        session_id=session.id,
        role="user",
        content=user_text,
        mode="compare" if payload.artifact_type in {"mindmap", "slides", "report"} else "qa",
    )
    cited_ids = set(generated.referenced_citation_ids)
    assistant_message = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=_assistant_summary(payload.artifact_type, content),
        mode=user_message.mode,
        confidence="medium",
        abstained=False,
        citations_json=[
            item.model_dump(mode="json")
            for item in generated.citations
            if item.citation_id in cited_ids
        ],
        claims_json=[],
        contradictions_json=[],
        verification_json={
            "cited_count": len(cited_ids),
            "resolved_citations": len(cited_ids),
            "dropped_invalid_citations": [],
            "claim_count": 0,
            "supported_claim_count": 0,
            "citation_coverage": 1.0,
            "top_retrieval_score": generated.top_retrieval_score,
            "evidence_sufficient": True,
        },
        model_used=generated.model_used,
        latency_ms=generated.latency_ms,
    )
    db.add_all([user_message, assistant_message])
    artifact = ResearchArtifact(
        workspace_id=workspace_id,
        session_id=session.id,
        created_by=current_user.id,
        artifact_type=payload.artifact_type,
        title=title,
        payload_json=content,
        citations_json=[item.model_dump(mode="json") for item in generated.citations],
        source_document_ids_json=generated.source_document_ids,
        state_json={},
        model_used=generated.model_used,
        latency_ms=generated.latency_ms,
    )
    db.add(artifact)
    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace_id,
        action="workspace.artifact_created",
        resource_type="research_artifact",
        resource_id=artifact.id,
        details={"artifact_type": payload.artifact_type, "title": title},
    )
    db.commit()
    db.refresh(session)
    db.refresh(user_message)
    db.refresh(assistant_message)
    db.refresh(artifact)

    return GenerateArtifactResponse(
        artifact=_to_response(artifact),
        session=ChatSessionResponse.model_validate(session),
        user_message=_to_chat_response(user_message),
        assistant_message=_to_chat_response(assistant_message),
    )


@router.patch("/{artifact_id}", response_model=ArtifactResponse)
def update_artifact_state(
    workspace_id: str,
    artifact_id: str,
    payload: ArtifactStateUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ArtifactResponse:
    get_owned_workspace(workspace_id, current_user, db)
    artifact = _get_artifact_or_404(db, workspace_id, artifact_id, current_user.id)
    _validate_artifact_state(artifact, payload.state)
    artifact.state_json = payload.state
    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace_id,
        action="workspace.artifact_progress_updated",
        resource_type="research_artifact",
        resource_id=artifact.id,
        details={"artifact_type": artifact.artifact_type},
    )
    db.commit()
    db.refresh(artifact)
    return _to_response(artifact)


@router.delete("/{artifact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_artifact(
    workspace_id: str,
    artifact_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    get_owned_workspace(workspace_id, current_user, db)
    artifact = _get_artifact_or_404(db, workspace_id, artifact_id, current_user.id)
    log_audit_event(
        db,
        user_id=current_user.id,
        workspace_id=workspace_id,
        action="workspace.artifact_deleted",
        resource_type="research_artifact",
        resource_id=artifact.id,
        details={"artifact_type": artifact.artifact_type},
    )
    db.delete(artifact)
    db.commit()


@router.get("/{artifact_id}/export.pptx")
def export_slides_pptx(
    workspace_id: str,
    artifact_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    get_owned_workspace(workspace_id, current_user, db)
    artifact = _get_artifact_or_404(db, workspace_id, artifact_id, current_user.id)
    content = _create_pptx(artifact)
    safe_title = re.sub(r"[^A-Za-z0-9._-]+", "-", artifact.title).strip("-") or "slides"
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": f'attachment; filename="{safe_title}.pptx"'},
    )
