
from urllib.parse import urlparse, unquote

import pg8000

from app.core.config import settings


class DatabaseConfigurationError(RuntimeError):
    pass


def get_connection():
    if not settings.DATABASE_URL:
        raise DatabaseConfigurationError(
            "DATABASE_URL is required for database-backed endpoints."
        )

    database_url = urlparse(settings.DATABASE_URL)

    return pg8000.connect(
        user=unquote(database_url.username or ""),
        password=unquote(database_url.password or ""),
        host=database_url.hostname or "localhost",
        port=database_url.port or 5432,
        database=database_url.path.lstrip("/"),
        timeout=5,
    )


def test_database_connection():
    connection = get_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("SELECT 1")
        result = cursor.fetchone()
        cursor.close()

        return result[0] == 1
    finally:
        connection.close()
