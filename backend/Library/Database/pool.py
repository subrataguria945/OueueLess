import os
from contextlib import contextmanager
from pathlib import Path

from dotenv import load_dotenv
from psycopg_pool import ConnectionPool


load_dotenv(Path(__file__).resolve().parents[2] / ".env")

conninfo = (
    f"host={os.getenv('HOST')}"
    f" dbname={os.getenv('DATABASE')}"
    f" user={os.getenv('DB_USER')}"
    f" password={os.getenv('DB_PASSWORD')}"
    f" port={os.getenv('DB_PORT', '5432')}"
)

pool = ConnectionPool(
    conninfo=conninfo,
    min_size=2,
    max_size=10,
    timeout=10,
    open=False,
)


@contextmanager
def get_connection():
    if pool.closed:
        pool.open(wait=True)

    with pool.connection() as conn:
        yield conn
