def recommend_station(stations):
    available = [s for s in stations if s["status"] == "Available"]

    if available:
        return available[0]

    return None