from __future__ import annotations

from app.schemas.artifacts import QuizPayload, SlidesPayload
from app.schemas.chat import CitationRef
from app.services.artifacts import GeneratedArtifact


def _register_and_create_workspace(client, email: str) -> tuple[dict[str, str], str]:
    register = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Researcher", "password": "StrongPassword123!"},
    )
    assert register.status_code == 201, register.text
    headers = {"Authorization": f"Bearer {register.json()['access_token']}"}
    workspace = client.post(
        "/api/v1/workspaces",
        json={"name": "Artifact tests", "description": ""},
        headers=headers,
    )
    assert workspace.status_code == 201, workspace.text
    return headers, workspace.json()["id"]


def _citation() -> CitationRef:
    return CitationRef(
        citation_id="C1",
        chunk_id="chunk-1",
        document_id="document-1",
        document_name="source.pdf",
        page_number=1,
        slide_number=None,
        heading=None,
        section_path=None,
        extraction_method="native",
        excerpt="A source-grounded fact.",
        score=0.5,
    )


def test_artifact_generation_saves_chat_and_quiz_progress(client, monkeypatch):
    from app.api.routes import artifacts as artifact_routes

    headers, workspace_id = _register_and_create_workspace(client, "artifact@example.com")
    generated = GeneratedArtifact(
        payload=QuizPayload.model_validate(
            {
                "title": "Research quiz",
                "questions": [
                    {
                        "id": f"q{index}",
                        "question": f"Question {index}?",
                        "options": ["Correct", "Incorrect"],
                        "correct_answer_index": 0,
                        "explanation": "The source supports this answer.",
                        "citation_ids": ["C1"],
                    }
                    for index in range(1, 4)
                ],
            }
        ),
        citations=[_citation()],
        referenced_citation_ids=["C1"],
        source_document_ids=["document-1"],
        model_used="test-model",
        latency_ms=12,
        top_retrieval_score=0.25,
    )
    monkeypatch.setattr(artifact_routes, "generate_artifact", lambda *args, **kwargs: generated)

    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/artifacts",
        json={"artifact_type": "quiz"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["artifact"]["payload"]["title"] == "Research quiz"
    assert data["artifact"]["citations"][0]["citation_id"] == "C1"
    assert data["user_message"]["role"] == "user"
    assert data["assistant_message"]["role"] == "assistant"

    messages = client.get(
        f"/api/v1/workspaces/{workspace_id}/sessions/{data['session']['id']}/messages",
        headers=headers,
    )
    assert messages.status_code == 200
    assert [message["role"] for message in messages.json()] == ["user", "assistant"]

    state = {"answers": {"q1": 0}, "checked": True}
    update = client.patch(
        f"/api/v1/workspaces/{workspace_id}/artifacts/{data['artifact']['id']}",
        json={"state": state},
        headers=headers,
    )
    assert update.status_code == 200
    assert update.json()["state"] == state

    listed = client.get(f"/api/v1/workspaces/{workspace_id}/artifacts", headers=headers)
    assert listed.status_code == 200
    assert listed.json()[0]["id"] == data["artifact"]["id"]
    assert listed.json()[0]["state"] == state


def test_artifact_access_is_workspace_scoped_and_pptx_exports(client, monkeypatch):
    from app.api.routes import artifacts as artifact_routes

    owner_headers, workspace_id = _register_and_create_workspace(client, "slides-owner@example.com")
    stranger_headers, _ = _register_and_create_workspace(client, "slides-stranger@example.com")
    generated = GeneratedArtifact(
        payload=SlidesPayload.model_validate(
            {
                "title": "Evidence deck",
                "slides": [
                    {
                        "title": f"Slide {index}",
                        "bullets": ["A cited takeaway"],
                        "speaker_notes": "Presenter notes",
                        "citation_ids": ["C1"],
                    }
                    for index in range(1, 4)
                ],
            }
        ),
        citations=[_citation()],
        referenced_citation_ids=["C1"],
        source_document_ids=["document-1"],
        model_used="test-model",
        latency_ms=15,
        top_retrieval_score=0.35,
    )
    monkeypatch.setattr(artifact_routes, "generate_artifact", lambda *args, **kwargs: generated)

    created = client.post(
        f"/api/v1/workspaces/{workspace_id}/artifacts",
        json={"artifact_type": "slides"},
        headers=owner_headers,
    )
    assert created.status_code == 201, created.text
    artifact_id = created.json()["artifact"]["id"]

    export = client.get(
        f"/api/v1/workspaces/{workspace_id}/artifacts/{artifact_id}/export.pptx",
        headers=owner_headers,
    )
    assert export.status_code == 200
    assert export.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    )
    assert export.content.startswith(b"PK")

    forbidden = client.get(
        f"/api/v1/workspaces/{workspace_id}/artifacts",
        headers=stranger_headers,
    )
    assert forbidden.status_code == 404
