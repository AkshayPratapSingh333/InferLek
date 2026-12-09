from __future__ import annotations

import re
import time
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.schemas.chat import (
    CitationRef,
    ClaimItem,
    ContradictionItem,
    VerificationSummary,
)
from app.services.gemini import GeminiService
from app.services.retrieval import RetrievedChunk, hybrid_retrieve

_CITATION_PATTERN = re.compile(r"\[(C\d+)\]")


def _extract_citation_ids(text: str) -> list[str]:
    return _CITATION_PATTERN.findall(text or "")


def execute_grounded_qa(
    db: Session,
    *,
    workspace_id: str,
    question: str,
    mode: str = "qa",
    document_ids: list[str] | None = None,
    file_types: list[str] | None = None,
    section_filter: str | None = None,
    top_k: int = 8,
    gemini: GeminiService | None = None,
) -> dict[str, Any]:
    started = time.perf_counter()
    settings = get_settings()
    gemini_svc = gemini or GeminiService()

    retrieved: list[RetrievedChunk] = hybrid_retrieve(
        db,
        workspace_id=workspace_id,
        question=question,
        mode=mode,
        document_ids=document_ids,
        file_types=file_types,
        section_filter=section_filter,
        top_k=top_k,
        gemini=gemini_svc,
    )

    top_rrf_score = max((item.rrf_score for item in retrieved), default=0.0)
    evidence_sufficient = bool(retrieved) and (
        top_rrf_score >= settings.MIN_EVIDENCE_SCORE or any(item.keyword_rank == 1 for item in retrieved)
    )

    if not evidence_sufficient:
        latency_ms = int((time.perf_counter() - started) * 1000)
        reason = (
            "No indexed passages in the selected workspace documents matched your query."
            if not retrieved
            else "Retrieved passages had low relevance to your question, so the system abstained rather than guessing."
        )
        return {
            "answer": f"Insufficient evidence to answer reliably. {reason}",
            "confidence": "insufficient",
            "abstained": True,
            "abstention_reason": reason,
            "citations": [],
            "claims": [],
            "contradictions": [],
            "verification": VerificationSummary(
                cited_count=0,
                resolved_citations=0,
                dropped_invalid_citations=[],
                claim_count=0,
                supported_claim_count=0,
                citation_coverage=0.0,
                top_retrieval_score=round(top_rrf_score, 6),
                evidence_sufficient=False,
            ).model_dump(),
            "model_used": "abstention-gate",
            "latency_ms": latency_ms,
        }

    evidence_blocks: list[dict[str, Any]] = []
    citation_map: dict[str, CitationRef] = {}
    for idx, item in enumerate(retrieved, start=1):
        cid = f"C{idx}"
        excerpt = " ".join(item.chunk.content.split())
        if len(excerpt) > 360:
            excerpt = excerpt[:357].rstrip() + "..."

        citation_ref = CitationRef(
            citation_id=cid,
            chunk_id=item.chunk.id,
            document_id=item.document.id,
            document_name=item.document.original_filename,
            page_number=item.chunk.page_number,
            slide_number=item.chunk.slide_number,
            heading=item.chunk.heading,
            section_path=item.chunk.section_path,
            extraction_method=item.chunk.extraction_method,
            excerpt=item.chunk.content,
            score=item.rerank_score,
        )
        citation_map[cid] = citation_ref
        evidence_blocks.append(
            {
                "citation_id": cid,
                "chunk_id": item.chunk.id,
                "document_name": item.document.original_filename,
                "page_number": item.chunk.page_number,
                "slide_number": item.chunk.slide_number,
                "section_path": item.chunk.section_path,
                "extraction_method": item.chunk.extraction_method,
                "content": item.chunk.content,
            }
        )

    raw_output, model_used = gemini_svc.generate_grounded_answer(
        question=question,
        mode=mode,
        evidence_blocks=evidence_blocks,
    )

    answer_text = str(raw_output.get("answer") or "").strip()
    abstained = bool(raw_output.get("abstained", False))
    abstention_reason = raw_output.get("abstention_reason")
    confidence = str(raw_output.get("confidence") or ("insufficient" if abstained else "medium"))

    # Citation resolution & verification
    dropped_invalid: list[str] = []
    used_citation_ids: list[str] = []

    def _filter_cids(cids: list[str]) -> list[str]:
        valid = []
        for c in cids:
            norm = c.strip().strip("[]")
            if norm in citation_map:
                if norm not in valid:
                    valid.append(norm)
                if norm not in used_citation_ids:
                    used_citation_ids.append(norm)
            else:
                if norm and norm not in dropped_invalid:
                    dropped_invalid.append(norm)
        return valid

    inline_cids = _filter_cids(_extract_citation_ids(answer_text))
    for bad_cid in dropped_invalid:
        answer_text = answer_text.replace(f"[{bad_cid}]", "")

    verified_claims: list[ClaimItem] = []
    for raw_claim in raw_output.get("claims") or []:
        if not isinstance(raw_claim, dict):
            continue
        c_text = str(raw_claim.get("text") or "").strip()
        if not c_text:
            continue
        valid_cids = _filter_cids([str(x) for x in (raw_claim.get("citation_ids") or [])])
        verified_claims.append(
            ClaimItem(
                text=c_text,
                citation_ids=valid_cids,
                supported=len(valid_cids) > 0,
            )
        )

    verified_contradictions: list[ContradictionItem] = []
    for raw_contra in raw_output.get("contradictions") or []:
        if not isinstance(raw_contra, dict):
            continue
        topic = str(raw_contra.get("topic") or "").strip()
        perspectives = [str(p).strip() for p in (raw_contra.get("perspectives") or []) if str(p).strip()]
        valid_cids = _filter_cids([str(x) for x in (raw_contra.get("citation_ids") or [])])
        if topic and perspectives:
            verified_contradictions.append(
                ContradictionItem(topic=topic, perspectives=perspectives, citation_ids=valid_cids)
            )

    supported_claims = sum(1 for c in verified_claims if c.supported)
    claim_count = len(verified_claims)
    citation_coverage = round(supported_claims / claim_count, 3) if claim_count > 0 else (1.0 if inline_cids else 0.0)

    # Return only cited references (or top 3 retrieved if abstained with context)
    resolved_citations = [citation_map[cid].model_dump() for cid in used_citation_ids if cid in citation_map]
    if not abstained and not resolved_citations and claim_count > 0:
        abstained = True
        confidence = "insufficient"
        abstention_reason = (
            abstention_reason
            or "Generated claims could not be verified against valid retrieved source citations."
        )

    latency_ms = int((time.perf_counter() - started) * 1000)
    verification = VerificationSummary(
        cited_count=len(inline_cids) + sum(len(c.citation_ids) for c in verified_claims),
        resolved_citations=len(resolved_citations),
        dropped_invalid_citations=dropped_invalid,
        claim_count=claim_count,
        supported_claim_count=supported_claims,
        citation_coverage=citation_coverage,
        top_retrieval_score=round(top_rrf_score, 6),
        evidence_sufficient=evidence_sufficient,
    )

    return {
        "answer": answer_text,
        "confidence": confidence,
        "abstained": abstained,
        "abstention_reason": abstention_reason,
        "citations": resolved_citations,
        "claims": [c.model_dump() for c in verified_claims],
        "contradictions": [c.model_dump() for c in verified_contradictions],
        "verification": verification.model_dump(),
        "model_used": model_used,
        "latency_ms": latency_ms,
    }
