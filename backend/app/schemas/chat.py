from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class CitationRef(BaseModel):
    citation_id: str
    chunk_id: str
    document_id: str
    document_name: str
    page_number: int | None = None
    slide_number: int | None = None
    heading: str | None = None
    section_path: str | None = None
    extraction_method: str
    excerpt: str
    score: float = 0.0


class ClaimItem(BaseModel):
    text: str
    citation_ids: list[str] = Field(default_factory=list)
    supported: bool = True


class ContradictionItem(BaseModel):
    topic: str
    perspectives: list[str] = Field(default_factory=list)
    citation_ids: list[str] = Field(default_factory=list)


class VerificationSummary(BaseModel):
    cited_count: int = 0
    resolved_citations: int = 0
    dropped_invalid_citations: list[str] = Field(default_factory=list)
    claim_count: int = 0
    supported_claim_count: int = 0
    citation_coverage: float = 0.0
    top_retrieval_score: float = 0.0
    evidence_sufficient: bool = False


class QueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    session_id: str | None = None
    mode: Literal["qa", "compare"] = "qa"
    document_ids: list[str] | None = None
    file_types: list[str] | None = None
    section_filter: str | None = None
    top_k: int = Field(default=8, ge=1, le=20)


class ChatMessageResponse(BaseModel):
    id: str
    session_id: str
    role: str
    content: str
    mode: str
    confidence: str | None = None
    abstained: bool = False
    abstention_reason: str | None = None
    citations: list[CitationRef] = Field(default_factory=list)
    claims: list[ClaimItem] = Field(default_factory=list)
    contradictions: list[ContradictionItem] = Field(default_factory=list)
    verification: VerificationSummary = Field(default_factory=VerificationSummary)
    model_used: str | None = None
    latency_ms: int | None = None
    created_at: datetime


class ChatSessionResponse(BaseModel):
    id: str
    workspace_id: str
    title: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class QueryResponse(BaseModel):
    session: ChatSessionResponse
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse
