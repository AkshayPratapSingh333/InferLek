from datetime import datetime
import json
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.chat import ChatMessageResponse, ChatSessionResponse, CitationRef

ArtifactType = Literal["mindmap", "quiz", "flashcards", "slides", "report", "infographic", "readme"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class MindMapNode(StrictModel):
    id: str = Field(min_length=1, max_length=80)
    label: str = Field(min_length=1, max_length=180)
    detail: str = Field(default="", max_length=600)
    parent_id: str | None = None
    citation_ids: list[str] = Field(min_length=1)


class MindMapPayload(StrictModel):
    title: str = Field(min_length=1, max_length=180)
    nodes: list[MindMapNode] = Field(min_length=2, max_length=60)

    @model_validator(mode="after")
    def validate_tree(self) -> "MindMapPayload":
        ids = {node.id for node in self.nodes}
        if len(ids) != len(self.nodes):
            raise ValueError("Mind map node IDs must be unique.")
        if not any(node.parent_id is None for node in self.nodes):
            raise ValueError("Mind map must contain a root node.")
        for node in self.nodes:
            if node.parent_id is not None and (node.parent_id not in ids or node.parent_id == node.id):
                raise ValueError("Mind map parent IDs must refer to another existing node.")
        for node in self.nodes:
            seen: set[str] = set()
            parent_id = node.parent_id
            while parent_id is not None:
                if parent_id in seen or parent_id == node.id:
                    raise ValueError("Mind map hierarchy must not contain cycles.")
                seen.add(parent_id)
                parent = next((candidate for candidate in self.nodes if candidate.id == parent_id), None)
                parent_id = parent.parent_id if parent else None
        return self


class QuizQuestion(StrictModel):
    id: str = Field(min_length=1, max_length=80)
    question: str = Field(min_length=1, max_length=1000)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_answer_index: int = Field(ge=0)
    explanation: str = Field(min_length=1, max_length=1500)
    citation_ids: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_answer_index(self) -> "QuizQuestion":
        if self.correct_answer_index >= len(self.options):
            raise ValueError("Correct answer index must refer to an available option.")
        return self


class QuizPayload(StrictModel):
    title: str = Field(min_length=1, max_length=180)
    questions: list[QuizQuestion] = Field(min_length=3, max_length=30)


class Flashcard(StrictModel):
    id: str = Field(min_length=1, max_length=80)
    front: str = Field(min_length=1, max_length=500)
    back: str = Field(min_length=1, max_length=1500)
    citation_ids: list[str] = Field(min_length=1)


class FlashcardsPayload(StrictModel):
    title: str = Field(min_length=1, max_length=180)
    cards: list[Flashcard] = Field(min_length=2, max_length=40)


class Slide(StrictModel):
    title: str = Field(min_length=1, max_length=180)
    bullets: list[str] = Field(min_length=1, max_length=8)
    speaker_notes: str = Field(default="", max_length=3000)
    citation_ids: list[str] = Field(min_length=1)


class SlidesPayload(StrictModel):
    title: str = Field(min_length=1, max_length=180)
    slides: list[Slide] = Field(min_length=3, max_length=30)


class ReportSection(StrictModel):
    heading: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=6000)
    citation_ids: list[str] = Field(min_length=1)


class ReportPayload(StrictModel):
    title: str = Field(min_length=1, max_length=180)
    abstract: str = Field(min_length=1, max_length=4000)
    sections: list[ReportSection] = Field(min_length=2, max_length=20)


class InfographicMetric(StrictModel):
    label: str = Field(min_length=1, max_length=100)
    value: str = Field(min_length=1, max_length=100)
    detail: str = Field(min_length=1, max_length=500)
    citation_ids: list[str] = Field(min_length=1)


class InfographicPayload(StrictModel):
    title: str = Field(min_length=1, max_length=180)
    subtitle: str = Field(default="", max_length=300)
    metrics: list[InfographicMetric] = Field(min_length=1, max_length=12)


class ReadmePayload(StrictModel):
    title: str = Field(min_length=1, max_length=180)
    summary: str = Field(min_length=1, max_length=3000)
    mermaid: str = Field(min_length=1, max_length=12000)
    citation_ids: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_diagram_kind(self) -> "ReadmePayload":
        first_line = self.mermaid.strip().splitlines()[0].strip().lower()
        if not first_line.startswith(("flowchart", "graph", "sequencediagram", "classdiagram", "erdiagram")):
            raise ValueError("README diagram must start with a supported Mermaid diagram declaration.")
        return self


ArtifactPayload = (
    MindMapPayload
    | QuizPayload
    | FlashcardsPayload
    | SlidesPayload
    | ReportPayload
    | InfographicPayload
    | ReadmePayload
)

ARTIFACT_MODELS: dict[str, type[StrictModel]] = {
    "mindmap": MindMapPayload,
    "quiz": QuizPayload,
    "flashcards": FlashcardsPayload,
    "slides": SlidesPayload,
    "report": ReportPayload,
    "infographic": InfographicPayload,
    "readme": ReadmePayload,
}


class GenerateArtifactRequest(BaseModel):
    artifact_type: ArtifactType
    session_id: str | None = None
    document_ids: list[str] | None = None
    question: str | None = Field(default=None, max_length=1000)
    top_k: int = Field(default=10, ge=3, le=20)


class ArtifactStateUpdate(BaseModel):
    state: dict[str, Any]

    @model_validator(mode="after")
    def limit_state_size(self) -> "ArtifactStateUpdate":
        if len(json.dumps(self.state, ensure_ascii=True)) > 65536:
            raise ValueError("Artifact progress state must not exceed 64 KiB.")
        return self


class ArtifactResponse(BaseModel):
    id: str
    workspace_id: str
    session_id: str | None
    artifact_type: ArtifactType
    title: str
    payload: dict[str, Any]
    citations: list[CitationRef]
    source_document_ids: list[str]
    state: dict[str, Any]
    model_used: str | None
    latency_ms: int | None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class GenerateArtifactResponse(BaseModel):
    artifact: ArtifactResponse
    session: ChatSessionResponse
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse
