from __future__ import annotations

from dataclasses import dataclass
import math
import re
from typing import Any

import numpy as np
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.document import Document, DocumentChunk
from app.services.gemini import GeminiService
from app.services.vector_store import PineconeVectorStore


@dataclass(slots=True)
class RetrievedChunk:
    chunk: DocumentChunk
    document: Document
    dense_rank: int | None
    keyword_rank: int | None
    rrf_score: float
    rerank_score: float


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9_]+", text.lower())


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom == 0.0:
        return 0.0
    return float(np.dot(va, vb) / denom)


def _jaccard_similarity(text_a: str, text_b: str) -> float:
    set_a = set(_tokenize(text_a))
    set_b = set(_tokenize(text_b))
    if not set_a or not set_b:
        return 0.0
    return len(set_a & set_b) / len(set_a | set_b)


def _base_filtered_stmt(
    workspace_id: str,
    document_ids: list[str] | None,
    file_types: list[str] | None,
    section_filter: str | None,
) -> Select:
    stmt = (
        select(DocumentChunk, Document)
        .join(Document, DocumentChunk.document_id == Document.id)
        .where(
            DocumentChunk.workspace_id == workspace_id,
            Document.status == "ready",
        )
    )
    if document_ids:
        stmt = stmt.where(Document.id.in_(document_ids))
    if file_types:
        stmt = stmt.where(Document.file_type.in_(file_types))
    if section_filter:
        stmt = stmt.where(DocumentChunk.section_path.ilike(f"%{section_filter}%"))
    return stmt


def hybrid_retrieve(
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
    vector_store: PineconeVectorStore | None = None,
) -> list[RetrievedChunk]:
    settings = get_settings()
    gemini_svc = gemini or GeminiService()
    vstore = vector_store or PineconeVectorStore()

    sub_queries = gemini_svc.decompose_query(question, mode=mode)
    if not sub_queries:
        return []

    query_embeddings = gemini_svc.embed_texts(sub_queries, task_type="RETRIEVAL_QUERY")
    dialect_name = db.bind.dialect.name if db.bind is not None else "sqlite"

    dense_ranks: dict[str, int] = {}
    keyword_ranks: dict[str, int] = {}
    chunk_map: dict[str, tuple[DocumentChunk, Document]] = {}
    rrf_scores: dict[str, float] = {}
    rrf_k = settings.RRF_K
    candidate_pool = max(20, top_k * 3)

    # 1. Dense semantic retrieval: Pinecone primary, local JSON cosine fallback if Pinecone is unconfigured
    if vstore.is_configured:
        for q_emb in query_embeddings:
            matches = vstore.query(
                workspace_id=workspace_id,
                query_embedding=q_emb,
                top_k=candidate_pool * (2 if section_filter else 1),
                document_ids=document_ids,
                file_types=file_types,
            )
            matched_ids = [cid for cid, score in matches if score > 0.0]
            if not matched_ids:
                continue

            rows = db.execute(
                _base_filtered_stmt(workspace_id, document_ids, file_types, section_filter).where(
                    DocumentChunk.id.in_(matched_ids)
                )
            ).all()
            row_by_id = {chunk.id: (chunk, doc) for chunk, doc in rows}

            rank = 0
            for cid in matched_ids:
                if cid not in row_by_id:
                    continue
                rank += 1
                chunk_map[cid] = row_by_id[cid]
                dense_ranks[cid] = min(dense_ranks.get(cid, rank), rank)
                rrf_scores[cid] = rrf_scores.get(cid, 0.0) + (1.0 / (rrf_k + rank))
                if rank >= candidate_pool:
                    break
    else:
        all_dense_rows = db.execute(
            _base_filtered_stmt(workspace_id, document_ids, file_types, section_filter)
        ).all()
        for q_emb in query_embeddings:
            dense_scored = []
            for chunk, doc in all_dense_rows:
                chunk_map[chunk.id] = (chunk, doc)
                sim = _cosine_similarity(q_emb, chunk.embedding or [])
                dense_scored.append((sim, chunk.id))
            dense_scored.sort(key=lambda x: x[0], reverse=True)
            for rank, (sim, cid) in enumerate(dense_scored[:candidate_pool], start=1):
                if sim <= 0.0:
                    continue
                dense_ranks[cid] = min(dense_ranks.get(cid, rank), rank)
                rrf_scores[cid] = rrf_scores.get(cid, 0.0) + (1.0 / (rrf_k + rank))

    # 2. Keyword retrieval: PostgreSQL full-text search on Postgres, BM25 fallback on SQLite
    if dialect_name == "postgresql":
        for q_text in sub_queries:
            ts_query = func.websearch_to_tsquery("english", q_text)
            ts_vec = func.to_tsvector("english", DocumentChunk.content)
            kw_stmt = (
                _base_filtered_stmt(workspace_id, document_ids, file_types, section_filter)
                .where(ts_vec.op("@@")(ts_query))
                .order_by(func.ts_rank_cd(ts_vec, ts_query).desc())
                .limit(candidate_pool)
            )
            for rank, (chunk, doc) in enumerate(db.execute(kw_stmt).all(), start=1):
                chunk_map[chunk.id] = (chunk, doc)
                keyword_ranks[chunk.id] = min(keyword_ranks.get(chunk.id, rank), rank)
                rrf_scores[chunk.id] = rrf_scores.get(chunk.id, 0.0) + (1.0 / (rrf_k + rank))
    else:
        all_rows = db.execute(_base_filtered_stmt(workspace_id, document_ids, file_types, section_filter)).all()
        if all_rows:
            doc_freq: dict[str, int] = {}
            chunk_tokens: dict[str, list[str]] = {}
            for chunk, doc in all_rows:
                chunk_map[chunk.id] = (chunk, doc)
                tokens = _tokenize(chunk.content)
                chunk_tokens[chunk.id] = tokens
                for tok in set(tokens):
                    doc_freq[tok] = doc_freq.get(tok, 0) + 1

            total_docs = len(all_rows)
            avg_len = sum(len(t) for t in chunk_tokens.values()) / max(1, total_docs)
            k1, b = 1.5, 0.75

            for q_text in sub_queries:
                q_tokens = _tokenize(q_text)
                kw_scored = []
                for chunk, _ in all_rows:
                    tokens = chunk_tokens[chunk.id]
                    if not tokens or not q_tokens:
                        continue
                    tf_map: dict[str, int] = {}
                    for tok in tokens:
                        tf_map[tok] = tf_map.get(tok, 0) + 1
                    score = 0.0
                    for qt in q_tokens:
                        tf = tf_map.get(qt, 0)
                        if tf == 0:
                            continue
                        df = doc_freq.get(qt, 0)
                        idf = math.log(1.0 + (total_docs - df + 0.5) / (df + 0.5))
                        denom = tf + k1 * (1.0 - b + b * (len(tokens) / max(1.0, avg_len)))
                        score += idf * ((tf * (k1 + 1.0)) / denom)
                    if score > 0.0:
                        kw_scored.append((score, chunk.id))
                kw_scored.sort(key=lambda x: x[0], reverse=True)
                for rank, (_, cid) in enumerate(kw_scored[:candidate_pool], start=1):
                    keyword_ranks[cid] = min(keyword_ranks.get(cid, rank), rank)
                    rrf_scores[cid] = rrf_scores.get(cid, 0.0) + (1.0 / (rrf_k + rank))

    if not rrf_scores:
        return []

    merged: list[dict[str, Any]] = []
    for cid, score in sorted(rrf_scores.items(), key=lambda x: x[1], reverse=True)[:candidate_pool]:
        chunk, doc = chunk_map[cid]
        merged.append(
            {
                "chunk_id": cid,
                "chunk": chunk,
                "document": doc,
                "document_name": doc.original_filename,
                "page_number": chunk.page_number,
                "slide_number": chunk.slide_number,
                "section_path": chunk.section_path,
                "content": chunk.content,
                "rrf_score": round(score, 6),
                "rerank_score": round(score, 6),
            }
        )

    reranked = gemini_svc.rerank_candidates(question, merged, top_k=top_k * 2)

    # Deduplicate near-identical passages while preserving highest-scoring metadata
    final_results: list[RetrievedChunk] = []
    for item in reranked:
        if any(_jaccard_similarity(item["content"], existing.chunk.content) >= 0.85 for existing in final_results):
            continue
        cid = item["chunk_id"]
        final_results.append(
            RetrievedChunk(
                chunk=item["chunk"],
                document=item["document"],
                dense_rank=dense_ranks.get(cid),
                keyword_rank=keyword_ranks.get(cid),
                rrf_score=item["rrf_score"],
                rerank_score=item["rerank_score"],
            )
        )
        if len(final_results) >= top_k:
            break

    return final_results
