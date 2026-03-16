CREATE TABLE IF NOT EXISTS users(
id INTEGER PRIMARY KEY AUTOINCREMENT,
name TEXT,
email TEXT,
password TEXT
);

CREATE TABLE IF NOT EXISTS stations(
id INTEGER PRIMARY KEY AUTOINCREMENT,
name TEXT,
latitude REAL,
longitude REAL,
status TEXT,
available_slots INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS charging_sessions(
id INTEGER PRIMARY KEY AUTOINCREMENT,
station_id INTEGER,
units REAL,
total_cost REAL
);

CREATE TABLE IF NOT EXISTS bookings(
id INTEGER PRIMARY KEY AUTOINCREMENT,
station_id INTEGER,
user_name TEXT,
slot_time TEXT,
status TEXT
);

INSERT INTO stations (name, latitude, longitude, status, available_slots)
SELECT "Station A", 19.0760, 72.8777, "Available", 3
WHERE NOT EXISTS (SELECT 1 FROM stations WHERE name = "Station A");

INSERT INTO stations (name, latitude, longitude, status, available_slots)
SELECT "Station B", 19.09, 72.88, "Busy", 1
WHERE NOT EXISTS (SELECT 1 FROM stations WHERE name = "Station B");
