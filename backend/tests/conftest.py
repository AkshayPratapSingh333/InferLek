import os
from pathlib import Path
import tempfile

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="session")
def test_env(tmp_path_factory):
    tmp_dir = tmp_path_factory.mktemp("inferlek_test")
    db_path = Path(tmp_dir) / "test.db"
    upload_dir = Path(tmp_dir) / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)

    os.environ["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
    os.environ["UPLOAD_DIR"] = str(upload_dir)
    os.environ["INGESTION_MODE"] = "inline"
    os.environ["GEMINI_API_KEY"] = ""
    os.environ["PINECONE_API_KEY"] = ""
    os.environ["SECRET_KEY"] = "test-secret-key"

    from app.core.config import get_settings

    get_settings.cache_clear()
    return tmp_dir


@pytest.fixture()
def client(test_env):
    from app.db.base import Base
    from app.db.session import engine, init_db
    from app.main import create_app

    Base.metadata.drop_all(bind=engine)
    init_db()
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client
