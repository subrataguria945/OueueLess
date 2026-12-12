import os 
from  contextlib import contextmanager
from dotenv import load_dotenv
from psycopg_pool import ConnectionPool

load_dotenv()

conninfo = (
    f"host={os.getenv('HOST')} "
    f"dbname={os.getenv('DATABASE')} "
    f"user={os.getenv('DB_USER')} "
    f"password={os.getenv('DB_PASSWORD')} "
    f"port={os.getenv('DB_PORT', '5432')}"
)

pool = ConnectionPool(
    conninfo=conninfo,
    min_size=2,
    max_size=10,
    timeout=10,
    max_lifetime=600,
    check=ConnectionPool.check_connection,
    open=False,
)

@contextmanager
def get_connection():
    with pool.connection() as conn:
        yield conn