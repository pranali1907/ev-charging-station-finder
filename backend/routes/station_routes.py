import json
import os
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from flask import Blueprint, jsonify, request
from database.db_connection import get_db

station_bp = Blueprint("stations", __name__)
LIVE_STATION_ID_OFFSET = 1000000
OVERPASS_STATION_ID_OFFSET = 2000000
LOCAL_DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "verified_stations.json"


def build_station_payload(row):
    available_slots = row["available_slots"]
    charging_power = 30 + (row["id"] * 10)
    waiting_time = 0 if row["status"] == "Available" and available_slots > 0 else 10
    price_per_unit = 12 + row["id"]

    return {
        "id": row["id"],
        "name": row["name"],
        "lat": row["latitude"],
        "lng": row["longitude"],
        "status": row["status"],
        "available_slots": available_slots,
        "charging_power": charging_power,
        "waiting_time": waiting_time,
        "price_per_unit": price_per_unit,
        "charging_type": "AC / DC",
        "address": "Demo station from local database",
        "connector_summary": "Basic EV charging support",
    }


def build_live_station_payload(item, index):
    address = item.get("AddressInfo") or {}
    connections = item.get("Connections") or []
    connection_count = len(connections)
    status_info = item.get("StatusType") or {}
    operator_info = item.get("OperatorInfo") or {}
    title = address.get("Title") or operator_info.get("Title") or f"Charging Station {index + 1}"

    status = status_info.get("Title") or "Available"
    available_slots = connection_count if connection_count > 0 else 1
    charging_power = 0
    charging_types = []

    for connection in connections:
        power_kw = connection.get("PowerKW")
        if power_kw:
            charging_power = max(charging_power, power_kw)

        level = connection.get("Level")
        connection_type = connection.get("ConnectionType") or {}
        type_name = connection_type.get("Title")
        if not type_name and isinstance(level, dict):
            type_name = level.get("Title")
        if type_name and type_name not in charging_types:
            charging_types.append(type_name)

    if not charging_power:
        charging_power = 30

    charging_type = ", ".join(charging_types[:3]) if charging_types else "EV Charging"

    return {
        "id": LIVE_STATION_ID_OFFSET + int(item.get("ID", index + 1)),
        "remote_id": item.get("ID"),
        "source": "openchargemap",
        "name": title,
        "lat": address.get("Latitude"),
        "lng": address.get("Longitude"),
        "status": status,
        "available_slots": available_slots,
        "charging_power": charging_power,
        "waiting_time": 0 if "operational" in status.lower() or "available" in status.lower() else 10,
        "price_per_unit": 18,
        "address": address.get("AddressLine1") or address.get("Town") or "",
        "charging_type": charging_type,
        "connector_summary": f"{connection_count or 1} connector(s)",
    }


def build_overpass_station_payload(item, index):
    tags = item.get("tags") or {}
    lat = item.get("lat")
    lng = item.get("lon")

    if lat is None or lng is None:
        center = item.get("center") or {}
        lat = center.get("lat")
        lng = center.get("lon")

    if lat is None or lng is None:
        return None

    station_name = (
        tags.get("name")
        or tags.get("operator")
        or tags.get("brand")
        or f"OSM Charging Station {index + 1}"
    )

    socket_types = []
    for key in ["socket:type2", "socket:ccs", "socket:chademo", "socket:type2_combo"]:
        if tags.get(key) and tags.get(key) not in ["0", "no"]:
            socket_types.append(key.replace("socket:", "").replace("_", " ").upper())

    charging_type = ", ".join(socket_types[:3]) if socket_types else "EV Charging"
    power_text = tags.get("capacity") or tags.get("socket:output") or tags.get("max_power")
    connector_summary = tags.get("socket") or tags.get("description") or "OSM connector details"
    address_parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:city"),
    ]
    address = " ".join(part for part in address_parts if part)

    return {
        "id": OVERPASS_STATION_ID_OFFSET + int(item.get("id", index + 1)),
        "remote_id": item.get("id"),
        "source": "overpass",
        "name": station_name,
        "lat": lat,
        "lng": lng,
        "status": "Available",
        "available_slots": 1,
        "charging_power": power_text or "Unknown",
        "waiting_time": 0,
        "price_per_unit": 0,
        "address": address,
        "charging_type": charging_type,
        "connector_summary": connector_summary,
    }


def fetch_live_stations(latitude, longitude, distance_km):
    params = {
        "output": "json",
        "countrycode": "IN",
        "latitude": latitude,
        "longitude": longitude,
        "distance": distance_km,
        "distanceunit": "KM",
        "maxresults": 20,
        "compact": "true",
        "verbose": "false",
    }

    api_key = os.getenv("OPENCHARGEMAP_API_KEY")
    if api_key:
        params["key"] = api_key

    url = "https://api.openchargemap.io/v3/poi/?" + urlencode(params)
    req = Request(
        url,
        headers={
            "User-Agent": "EVChargingLiveProject/1.0",
            "Accept": "application/json",
        },
    )

    with urlopen(req, timeout=8) as response:
        payload = json.loads(response.read().decode("utf-8"))

    stations = []
    for index, item in enumerate(payload):
        station = build_live_station_payload(item, index)
        if station["lat"] is None or station["lng"] is None:
            continue
        stations.append(station)

    return stations


def fetch_overpass_stations(latitude, longitude, distance_km):
    radius_m = max(int(float(distance_km) * 1000), 1000)
    query = f"""
    [out:json][timeout:25];
    (
      node["amenity"="charging_station"](around:{radius_m},{latitude},{longitude});
      way["amenity"="charging_station"](around:{radius_m},{latitude},{longitude});
      relation["amenity"="charging_station"](around:{radius_m},{latitude},{longitude});
    );
    out center tags;
    """

    payload = urlencode({"data": query}).encode("utf-8")
    req = Request(
        "https://overpass-api.de/api/interpreter",
        data=payload,
        headers={
            "User-Agent": "EVChargingLiveProject/1.0",
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "Accept": "application/json",
        },
    )

    with urlopen(req, timeout=12) as response:
        data = json.loads(response.read().decode("utf-8"))

    stations = []
    for index, item in enumerate(data.get("elements") or []):
        station = build_overpass_station_payload(item, index)
        if station:
            stations.append(station)

    return deduplicate_stations(stations)


def deduplicate_stations(stations):
    deduped = []
    seen = set()

    for station in stations:
        lat = station.get("lat")
        lng = station.get("lng")
        name = (station.get("name") or "").strip().lower()
        if lat is None or lng is None:
            continue

        key = (round(lat, 4), round(lng, 4), name)
        if key in seen:
            continue

        seen.add(key)
        deduped.append(station)

    return deduped


def calculate_distance_km(lat1, lng1, lat2, lng2):
    from math import atan2, cos, radians, sin, sqrt

    earth_radius_km = 6371
    dlat = radians(lat2 - lat1)
    dlng = radians(lng2 - lng1)
    a = (
        sin(dlat / 2) * sin(dlat / 2)
        + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlng / 2) * sin(dlng / 2)
    )
    c = 2 * atan2(sqrt(a), sqrt(1 - a))
    return earth_radius_km * c


def fetch_local_verified_stations(latitude, longitude, distance_km):
    if not LOCAL_DATA_FILE.exists():
        return [], ["local-missing"], distance_km

    items = load_local_verified_stations()

    stations = []
    for item in items:
        lat = item.get("lat")
        lng = item.get("lng")
        if lat is None or lng is None:
            continue

        distance = calculate_distance_km(latitude, longitude, lat, lng)
        if distance <= distance_km:
            stations.append(item)

    return stations, [f"local:{len(stations)}@{int(distance_km)}km"], distance_km


def load_local_verified_stations():
    if not LOCAL_DATA_FILE.exists():
        return []

    with LOCAL_DATA_FILE.open("r", encoding="utf-8") as file:
        return json.load(file)


def fetch_default_stations():
    stations = []

    db = get_db()
    rows = db.execute("SELECT * FROM stations").fetchall()
    db.close()
    stations.extend(build_station_payload(row) for row in rows)

    stations.extend(load_local_verified_stations())
    return deduplicate_stations(stations)


def fetch_openchargemap_live_stations(latitude, longitude, distance_km):
    search_radii = []
    for radius in [distance_km, max(distance_km * 2, 100), max(distance_km * 4, 200)]:
        radius = float(radius)
        if radius not in search_radii:
            search_radii.append(radius)

    latest_notes = []
    for search_radius in search_radii:
        try:
            live_stations = deduplicate_stations(fetch_live_stations(latitude, longitude, search_radius))
            latest_notes = [f"openchargemap:{len(live_stations)}@{int(search_radius)}km"]
            if live_stations:
                return live_stations, latest_notes, search_radius
        except Exception as error:
            latest_notes = [f"openchargemap_failed:{type(error).__name__}@{int(search_radius)}km"]

    return [], latest_notes, distance_km


def fetch_overpass_live_stations(latitude, longitude, distance_km):
    search_radii = []
    for radius in [distance_km, max(distance_km * 2, 20), max(distance_km * 4, 50)]:
        radius = float(radius)
        if radius not in search_radii:
            search_radii.append(radius)

    latest_notes = []
    for search_radius in search_radii:
        try:
            stations = fetch_overpass_stations(latitude, longitude, search_radius)
            latest_notes = [f"overpass:{len(stations)}@{int(search_radius)}km"]
            if stations:
                return stations, latest_notes, search_radius
        except Exception as error:
            latest_notes = [f"overpass_failed:{type(error).__name__}@{int(search_radius)}km"]

    return [], latest_notes, distance_km


def fetch_auto_live_stations(latitude, longitude, distance_km):
    source_notes = []
    combined = []
    actual_radius = distance_km

    local_stations, local_notes, _ = fetch_local_verified_stations(latitude, longitude, max(distance_km, 35))
    source_notes.extend(local_notes)
    combined.extend(local_stations)

    for fetcher in [fetch_overpass_live_stations, fetch_openchargemap_live_stations]:
        stations, notes, radius_used = fetcher(latitude, longitude, distance_km)
        source_notes.extend(notes)
        actual_radius = max(actual_radius, radius_used)
        if stations:
            combined.extend(stations)

    return deduplicate_stations(combined), source_notes, actual_radius


@station_bp.route("/stations")
def get_stations():
    latitude = request.args.get("lat", type=float)
    longitude = request.args.get("lng", type=float)
    distance_km = request.args.get("radius", default=50, type=float)
    requested_source = request.args.get("source", default="auto", type=str)
    source_notes = []

    if latitude is not None and longitude is not None:
        selected_source = (requested_source or "auto").strip().lower()
        strategies = {
            "local": [("local", fetch_local_verified_stations)],
            "overpass": [("overpass", fetch_overpass_live_stations)],
            "openchargemap": [("openchargemap", fetch_openchargemap_live_stations)],
            "auto": [("auto", fetch_auto_live_stations)],
        }
        selected_strategies = strategies.get(selected_source, strategies["auto"])

        for source_name, fetcher in selected_strategies:
            live_stations, notes, actual_radius = fetcher(latitude, longitude, distance_km)
            source_notes.extend(notes)
            if live_stations:
                response = jsonify(live_stations)
                response.headers["X-Station-Source"] = source_name
                response.headers["X-Station-Count"] = str(len(live_stations))
                response.headers["X-Station-Breakdown"] = ", ".join(source_notes)
                response.headers["X-Station-Radius-Used"] = str(int(actual_radius))
                response.headers["X-Station-Requested-Source"] = selected_source
                return response

    default_stations = fetch_default_stations()
    if default_stations:
        response = jsonify(default_stations)
        response.headers["X-Station-Source"] = "default-local"
        response.headers["X-Station-Count"] = str(len(default_stations))
        response.headers["X-Station-Requested-Source"] = requested_source
        if source_notes:
            response.headers["X-Station-Fallback"] = ", ".join(source_notes)
        return response

    response = jsonify([])
    response.headers["X-Station-Source"] = "live-empty"
    response.headers["X-Station-Count"] = "0"
    response.headers["X-Station-Requested-Source"] = requested_source
    if source_notes:
        response.headers["X-Station-Fallback"] = ", ".join(source_notes)
    return response


@station_bp.route("/stations/<int:station_id>")
def get_station(station_id):
    if station_id >= LIVE_STATION_ID_OFFSET:
        return jsonify({"message": "Live station details are available from map selection only"}), 404

    for station in load_local_verified_stations():
        if int(station.get("id", -1)) == station_id:
            return jsonify(station)

    db = get_db()
    station = db.execute("SELECT * FROM stations WHERE id=?", (station_id,)).fetchone()
    db.close()

    if not station:
        return jsonify({"message": "Station not found"}), 404

    return jsonify(build_station_payload(station))


@station_bp.route("/book_slot", methods=["POST"])
def book_slot():
    data = request.json
    db = get_db()

    station_id = data["station_id"]
    user_name = data["user_name"]
    slot_time = data["slot_time"]

    station = db.execute(
        "SELECT available_slots FROM stations WHERE id=?",
        (station_id,),
    ).fetchone()

    if not station:
        db.close()
        return {"message": "Station not found"}, 404

    if station["available_slots"] <= 0:
        db.close()
        return {"message": "No available slots at this station"}, 400

    db.execute(
        "INSERT INTO bookings(station_id,user_name,slot_time,status) VALUES(?,?,?,?)",
        (station_id, user_name, slot_time, "Booked"),
    )

    db.execute(
        "UPDATE stations SET available_slots = available_slots - 1 WHERE id=?",
        (station_id,),
    )

    db.commit()
    db.close()

    return {"message": "Slot booked successfully"}
