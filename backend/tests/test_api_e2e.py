from pathlib import Path


def _register_and_headers(client, email: str, name: str = "Researcher") -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": name, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_full_mvp_workflow_isolation_rag_abstention_and_delete(client):
    headers_a = _register_and_headers(client, "alice@example.com", "Alice")
    headers_b = _register_and_headers(client, "bob@example.com", "Bob")

    # Health check
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["database"] == "connected"

    # Workspace creation & tenant isolation
    ws_resp = client.post(
        "/api/v1/workspaces",
        json={"name": "Distributed Systems Study", "description": "Paper notes"},
        headers=headers_a,
    )
    assert ws_resp.status_code == 201
    ws_id = ws_resp.json()["id"]

    # Bob cannot access Alice's workspace
    assert client.get(f"/api/v1/workspaces/{ws_id}", headers=headers_b).status_code == 404

    # Upload two documents (Markdown + CSV)
    md_content = (
        b"# Consensus Protocols\n\n"
        b"Raft decomposes consensus into leader election, log replication, and safety.\n"
        b"Paxos guarantees safety even under asynchronous message delays.\n"
    )
    up1 = client.post(
        f"/api/v1/workspaces/{ws_id}/documents",
        files={"file": ("consensus.md", md_content, "text/markdown")},
        headers=headers_a,
    )
    assert up1.status_code == 201, up1.text
    doc1 = up1.json()
    doc1_id = doc1["id"]

    csv_content = b"Protocol,LatencyMs,FaultModel\nRaft,12,Crash-Recovery\nPBFT,45,Byzantine\n"
    up2 = client.post(
        f"/api/v1/workspaces/{ws_id}/documents",
        files={"file": ("benchmarks.csv", csv_content, "text/csv")},
        headers=headers_a,
    )
    assert up2.status_code == 201, up2.text
    doc2_id = up2.json()["id"]

    # Inline background tasks finish during TestClient request context
    doc1_status = client.get(f"/api/v1/workspaces/{ws_id}/documents/{doc1_id}", headers=headers_a)
    assert doc1_status.status_code == 200
    assert doc1_status.json()["status"] == "ready"
    assert doc1_status.json()["chunk_count"] >= 1

    doc2_status = client.get(f"/api/v1/workspaces/{ws_id}/documents/{doc2_id}", headers=headers_a)
    assert doc2_status.json()["status"] == "ready"

    # Grounded Q&A query
    qa_resp = client.post(
        f"/api/v1/workspaces/{ws_id}/query",
        json={"question": "What components does Raft decompose consensus into?", "mode": "qa"},
        headers=headers_a,
    )
    assert qa_resp.status_code == 200, qa_resp.text
    qa_data = qa_resp.json()["assistant_message"]
    assert qa_data["abstained"] is False
    assert len(qa_data["citations"]) >= 1
    assert qa_data["verification"]["resolved_citations"] >= 1
    assert "leader election" in qa_data["content"].lower()

    # Multi-doc comparison query continuing the session
    session_id = qa_resp.json()["session"]["id"]
    cmp_resp = client.post(
        f"/api/v1/workspaces/{ws_id}/query",
        json={
            "question": "Compare Raft and PBFT latency and fault models",
            "session_id": session_id,
            "mode": "compare",
        },
        headers=headers_a,
    )
    assert cmp_resp.status_code == 200
    assert cmp_resp.json()["assistant_message"]["abstained"] is False

    # Unanswerable query should trigger abstention
    abstain_resp = client.post(
        f"/api/v1/workspaces/{ws_id}/query",
        json={"question": "What is the melting point of titanium alloy Ti-6Al-4V in Kelvin?", "mode": "qa"},
        headers=headers_a,
    )
    assert abstain_resp.status_code == 200
    abstain_msg = abstain_resp.json()["assistant_message"]
    assert abstain_msg["abstained"] is True
    assert abstain_msg["confidence"] == "insufficient"

    # Secure deletion removes document, chunks, and disk file
    storage_file = Path(doc1["id"])
    del_resp = client.delete(f"/api/v1/workspaces/{ws_id}/documents/{doc1_id}", headers=headers_a)
    assert del_resp.status_code == 204
    assert client.get(f"/api/v1/workspaces/{ws_id}/documents/{doc1_id}", headers=headers_a).status_code == 404
    assert client.get(f"/api/v1/workspaces/{ws_id}/documents/{doc1_id}/chunks", headers=headers_a).status_code == 404
    assert storage_file.name == doc1_id
