"""
Database configuration and session management.
"""
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from app.config import settings


def _normalise_db_url(url: str) -> str:
    """
    Hosting platforms (e.g. Dokploy) typically provide a plain `postgresql://`
    or `postgres://` URL.  SQLAlchemy 2 can resolve that to the psycopg3
    dialect (`psycopg`) by default, but we ship `psycopg2-binary`.
    Force the psycopg2 dialect so the connection always works regardless of
    what the platform injects.
    """
    replacements = [
        ("postgresql+psycopg://", "postgresql+psycopg2://"),
        ("postgres+psycopg://",   "postgresql+psycopg2://"),
        ("postgresql://",          "postgresql+psycopg2://"),
        ("postgres://",            "postgresql+psycopg2://"),
    ]
    for old, new in replacements:
        if url.startswith(old):
            return new + url[len(old):]
    return url


# Create SQLAlchemy engine
# After a quiet hour the network may have dropped idle connections without telling either side: check one
# before using it and replace it after ten minutes, so the first request of the day never meets a dead one.
engine = create_engine(_normalise_db_url(settings.database_url), pool_pre_ping=True, pool_recycle=600)

# Create SessionLocal class for database sessions
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Create Base class for models
Base = declarative_base()


def get_db():
    """
    Dependency that provides a database session.
    Ensures the session is closed after each request.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
