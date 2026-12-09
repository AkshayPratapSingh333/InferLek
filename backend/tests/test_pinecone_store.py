from app.services.vector_store import PineconeVectorStore


class _FakeIndexList:
    def __init__(self, names: list[str]) -> None:
        self._names = names

    def names(self) -> list[str]:
        return self._names


class _FakePineconeIndex:
    def __init__(self) -> None:
        self.upserts: list[dict] = []
        self.queries: list[dict] = []
        self.deletes: list[dict] = []

    def upsert(self, *, vectors: list[dict], namespace: str) -> None:
        self.upserts.append({"namespace": namespace, "vectors": vectors})

    def query(self, **kwargs) -> dict:
        self.queries.append(kwargs)
        # Return matching first upserted vector ID if available
        if self.upserts and self.upserts[0]["vectors"]:
            first_id = self.upserts[0]["vectors"][0]["id"]
            return {"matches": [{"id": first_id, "score": 0.91}]}
        return {"matches": []}

    def delete(self, **kwargs) -> None:
        self.deletes.append(kwargs)


class _FakePineconeClient:
    def __init__(self) -> None:
        self.existing: list[str] = []
        self.created: list[dict] = []
        self.index = _FakePineconeIndex()

    def list_indexes(self) -> _FakeIndexList:
        return _FakeIndexList(self.existing)

    def create_index(self, **kwargs) -> None:
        self.created.append(kwargs)
        self.existing.append(kwargs["name"])

    def Index(self, name: str) -> _FakePineconeIndex:
        return self.index


def test_pinecone_vector_store_auto_creates_upserts_queries_and_deletes():
    fake_client = _FakePineconeClient()
    store = PineconeVectorStore(client=fake_client)
    assert store.is_configured is True

    upserted = store.upsert_chunks(
        workspace_id="ws-123",
        records=[
            {
                "id": "chunk-1",
                "values": [0.1, 0.2, 0.3],
                "document_id": "doc-1",
                "file_type": "pdf",
                "chunk_index": 0,
                "page_number": 2,
                "slide_number": None,
                "section_path": "Architecture",
                "heading": "Architecture",
            }
        ],
    )
    assert upserted == 1
    assert len(fake_client.created) == 1
    assert fake_client.created[0]["metric"] == "cosine"
    assert fake_client.index.upserts[0]["namespace"] == "ws-123"
    assert "slide_number" not in fake_client.index.upserts[0]["vectors"][0]["metadata"]

    hits = store.query(
        workspace_id="ws-123",
        query_embedding=[0.1, 0.2, 0.3],
        top_k=5,
        document_ids=["doc-1"],
        file_types=["pdf"],
    )
    assert hits == [("chunk-1", 0.91)]
    assert fake_client.index.queries[0]["filter"] == {
        "document_id": {"$in": ["doc-1"]},
        "file_type": {"$in": ["pdf"]},
    }

    store.delete_ids(workspace_id="ws-123", chunk_ids=["chunk-1"])
    assert fake_client.index.deletes[0] == {"ids": ["chunk-1"], "namespace": "ws-123"}

    store.delete_workspace_namespace(workspace_id="ws-123")
    assert fake_client.index.deletes[1] == {"delete_all": True, "namespace": "ws-123"}
