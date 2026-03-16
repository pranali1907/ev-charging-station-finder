import sqlite3
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "ev_charging.db"


def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS users(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            email TEXT,
            password TEXT,
            phone TEXT
        )
        """
    )

    cursor.execute("PRAGMA table_info(users)")
    user_columns = {row[1] for row in cursor.fetchall()}
    if "phone" not in user_columns:
        cursor.execute("ALTER TABLE users ADD COLUMN phone TEXT")

    cursor.execute(
        """
        SELECT lower(email) AS normalized_email, COUNT(*)
        FROM users
        WHERE email IS NOT NULL AND trim(email) != ''
        GROUP BY lower(email)
        HAVING COUNT(*) > 1
        """
    )
    duplicate_emails = cursor.fetchall()

    if not duplicate_emails:
        cursor.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
            ON users(email)
            """
        )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS stations(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            latitude REAL,
            longitude REAL,
            status TEXT,
            available_slots INTEGER DEFAULT 0
        )
        """
    )

    cursor.execute("PRAGMA table_info(stations)")
    station_columns = {row[1] for row in cursor.fetchall()}
    if "available_slots" not in station_columns:
        cursor.execute("ALTER TABLE stations ADD COLUMN available_slots INTEGER DEFAULT 0")

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS charging_sessions(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            station_id INTEGER,
            units REAL,
            total_cost REAL
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS bookings(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            station_id INTEGER,
            user_name TEXT,
            slot_time TEXT,
            status TEXT
        )
        """
    )

    conn.commit()
    conn.close()
