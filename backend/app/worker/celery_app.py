from celery import Celery

from app.core.config import get_settings
from app.services.ingestion_pipeline import process_document_by_id

settings = get_settings()

celery_app = Celery(
    "inferlek_worker",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
)
celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    broker_transport_options={"socket_connect_timeout": 2, "socket_timeout": 2},
)


@celery_app.task(name="inferlek.process_document", bind=True, max_retries=2, default_retry_delay=5)
def process_document_task(self, document_id: str) -> str:
    try:
        process_document_by_id(document_id)
        return document_id
    except Exception as exc:
        raise self.retry(exc=exc)
