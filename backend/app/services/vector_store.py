from __future__ import annotations

import logging
from typing import Any

from pinecone import Pinecone, ServerlessSpec

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class PineconeVectorStore:
    """Manages vector indexing, filtered similarity search, and deletion in Pinecone."""

    def __init__(self, client: Any | None = None) -> None:
        self.settings = get_settings()
        api_key = (self.settings.PINECONE_API_KEY or "").strip()
        self.is_configured = bool(client is not None or (api_key and api_key != "your-pinecone-api-key-here"))
        self._client = client
        self._index: Any | None = None

    def _get_client(self) -> Any:
        if self._client is None:
            self._client = Pinecone(api_key=self.settings.PINECONE_API_KEY.strip())
        return self._client

    def _get_index(self) -> Any:
        if self._index is not None:
            return self._index

        pc = self._get_client()
        index_name = self.settings.PINECONE_INDEX_NAME

        existing_names = set(pc.list_indexes().names())
        if index_name not in existing_names:
            if not self.settings.PINECONE_AUTO_CREATE_INDEX:
                raise RuntimeError(f"Pinecone index '{index_name}' does not exist.")
            logger.info(
                "Creating Pinecone serverless index '%s' (dim=%s, cloud=%s, region=%s)",
                index_name,
                self.settings.EMBEDDING_DIMENSIONS,
                self.settings.PINECONE_CLOUD,
                self.settings.PINECONE_REGION,
            )
            pc.create_index(
                name=index_name,
                dimension=self.settings.EMBEDDING_DIMENSIONS,
                metric="cosine",
                spec=ServerlessSpec(
                    cloud=self.settings.PINECONE_CLOUD,
                    region=self.settings.PINECONE_REGION,
                ),
            )

        self._index = pc.Index(index_name)
        return self._index

    def upsert_chunks(
        self,
        *,
        workspace_id: str,
        records: list[dict[str, Any]],
    ) -> int:
        """Upsert chunk vectors into Pinecone under the workspace namespace."""
        if not self.is_configured or not records:
            return 0

        index = self._get_index()
        vectors: list[dict[str, Any]] = []
        for rec in records:
            metadata: dict[str, Any] = {
                "workspace_id": workspace_id,
                "document_id": rec["document_id"],
                "file_type": rec["file_type"],
                "chunk_index": int(rec["chunk_index"]),
            }
            if rec.get("page_number") is not None:
                metadata["page_number"] = int(rec["page_number"])
            if rec.get("slide_number") is not None:
                metadata["slide_number"] = int(rec["slide_number"])
            if rec.get("section_path"):
                metadata["section_path"] = str(rec["section_path"])[:400]
            if rec.get("heading"):
                metadata["heading"] = str(rec["heading"])[:200]

            vectors.append(
                {
                    "id": rec["id"],
                    "values": [float(v) for v in rec["values"]],
                    "metadata": metadata,
                }
            )

        batch_size = 100
        for start in range(0, len(vectors), batch_size):
            index.upsert(vectors=vectors[start : start + batch_size], namespace=workspace_id)
        return len(vectors)

    def query(
        self,
        *,
        workspace_id: str,
        query_embedding: list[float],
        top_k: int = 20,
        document_ids: list[str] | None = None,
        file_types: list[str] | None = None,
    ) -> list[tuple[str, float]]:
        """Query Pinecone namespace with optional document/file_type metadata filters."""
        if not self.is_configured:
            return []

        index = self._get_index()
        metadata_filter: dict[str, Any] = {}
        if document_ids:
            metadata_filter["document_id"] = {"$in": document_ids}
        if file_types:
            metadata_filter["file_type"] = {"$in": file_types}

        kwargs: dict[str, Any] = {
            "namespace": workspace_id,
            "vector": [float(v) for v in query_embedding],
            "top_k": top_k,
            "include_metadata": False,
        }
        if metadata_filter:
            kwargs["filter"] = metadata_filter

        response = index.query(**kwargs)
        matches = response.get("matches", []) if isinstance(response, dict) else getattr(response, "matches", [])
        results: list[tuple[str, float]] = []
        for match in matches or []:
            m_id = match["id"] if isinstance(match, dict) else match.id
            m_score = match["score"] if isinstance(match, dict) else match.score
            results.append((str(m_id), float(m_score)))
        return results

    def delete_ids(self, *, workspace_id: str, chunk_ids: list[str]) -> None:
        if not self.is_configured or not chunk_ids:
            return
        index = self._get_index()
        batch_size = 500
        for start in range(0, len(chunk_ids), batch_size):
            index.delete(ids=chunk_ids[start : start + batch_size], namespace=workspace_id)

    def delete_workspace_namespace(self, *, workspace_id: str) -> None:
        if not self.is_configured:
            return
        index = self._get_index()
        try:
            index.delete(delete_all=True, namespace=workspace_id)
        except Exception as exc:
            logger.warning("Pinecone namespace cleanup for %s skipped/failed: %s", workspace_id, exc)
