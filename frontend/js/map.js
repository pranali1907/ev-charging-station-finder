var defaultCenter = [19.076, 72.8777];
var stationRadiusKm = 20;
var nearestStationsContainer = document.getElementById("nearestStations");
var locationStatus = document.getElementById("locationStatus");
var stationSearch = document.getElementById("stationSearch");
var mapNotice = document.getElementById("mapNotice");
var openChargeMapFrame = document.getElementById("openChargeMapFrame");
var navigateNearestBtn = document.getElementById("navigateNearestBtn");
var openLiveMapBtn = document.getElementById("openLiveMapBtn");
var backHomeBtn = document.getElementById("backHomeBtn");
var locationModeButtons = document.querySelectorAll("[data-location-mode]");
var isLeafletAvailable = typeof window.L !== "undefined";
var map = isLeafletAvailable ? L.map("map").setView(defaultCenter, 12) : null;
var userLat = null;
var userLng = null;
var userMarker = null;
var routingControl = null;
var stationsLayer = map ? L.layerGroup().addTo(map) : null;
var liveLocationWatchId = null;
var nearestStation = null;
var stationIndex = {};
var allStations = [];
var selectedSource = "auto";
var maxNearestStations = 5;
var selectedLocationMode = "live";
var savedLocations = {
  ichalkaranji: { lat: 16.6914, lng: 74.4605, label: "Ichalkaranji" },
  hupari: { lat: 16.6177, lng: 74.4046, label: "Hupari" },
  kolhapur: { lat: 16.705, lng: 74.2433, label: "Kolhapur" },
};
var searchTermsToIgnore = {
  "near me": true,
  "nearest": true,
  "nearest station": true,
  "nearby": true,
  "nearby station": true,
  "charging station": true,
  "charging stations": true,
  "near by charging station": true,
  "near by charging stations": true,
  "nearby charging station": true,
  "nearby charging stations": true,
  "ev charging station": true,
  "ev charging stations": true,
};

if (map) {
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
  })
    .on("tileerror", function () {
      showMapNotice("Map tiles are not loading. Check your internet connection, then use Live Chargers for an external map view.");
    })
    .addTo(map);

  window.addEventListener("load", function () {
    map.invalidateSize();
  });
} else {
  if (locationStatus) {
    locationStatus.textContent = "Map library did not load. Check internet access, then use Live Chargers to open stations in Google Maps.";
  }
  showMapNotice("Leaflet map could not load from CDN. The station list and Live Chargers button will still work.");
}

if (navigateNearestBtn) {
  navigateNearestBtn.addEventListener("click", function () {
    if (!nearestStation) {
      alert("Nearest station is not available right now. Clear the search box or wait for nearby stations to load.");
      return;
    }

    navigateToStation(nearestStation.lat, nearestStation.lng);
  });
}

if (backHomeBtn) {
  backHomeBtn.addEventListener("click", function () {
    window.location.href = "/index.html";
  });
}

if (openLiveMapBtn) {
  openLiveMapBtn.addEventListener("click", function () {
    openExternalLiveChargers();
  });
}

if (stationSearch) {
  stationSearch.addEventListener("input", function () {
    renderStations(allStations, userLat, userLng);
  });
  stationSearch.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      event.preventDefault();
      handleUniversalSearch();
    }
  });
}

if (locationModeButtons.length) {
  Array.prototype.forEach.call(locationModeButtons, function (button) {
    button.addEventListener("click", function () {
      var mode = button.getAttribute("data-location-mode") || "live";
      switchLocationMode(mode);
    });
  });
}

if (navigator.geolocation) {
  startLiveLocationTracking();
} else {
  locationStatus.textContent =
    "Geolocation is not supported in this browser. Showing all charging stations.";
  loadStations();
}

function loadStations(currentLat, currentLng) {
  var url = "/stations";
  if (typeof currentLat === "number" && typeof currentLng === "number") {
    url += "?lat=" + encodeURIComponent(currentLat) + "&lng=" + encodeURIComponent(currentLng) + "&radius=" + stationRadiusKm + "&source=" + encodeURIComponent(selectedSource);
  }

  fetch(url)
    .then(function (res) {
      if (!res.ok) {
        throw new Error("Failed to load stations");
      }
      var source = res.headers.get("X-Station-Source") || "unknown";
      var count = res.headers.get("X-Station-Count") || "0";
      var fallback = res.headers.get("X-Station-Fallback") || "";
      var breakdown = res.headers.get("X-Station-Breakdown") || "";
      var radiusUsed = res.headers.get("X-Station-Radius-Used") || String(stationRadiusKm);
      var requestedSource = res.headers.get("X-Station-Requested-Source") || selectedSource;

      if (source === "live-empty") {
        showEmbeddedOpenChargeMap(currentLat, currentLng);
      } else {
        hideEmbeddedOpenChargeMap();
      }
      if (fallback) {
        locationStatus.textContent = "Requested " + requestedSource + ". Fallback notes: " + fallback + ".";
      } else if (breakdown) {
        locationStatus.textContent =
          "Requested " + requestedSource +
          ". Loaded from " + source +
          ". Trace: " + breakdown +
          ". Radius used: " + radiusUsed + " km.";
      }

      return res.json();
    })
    .then(function (data) {
      if ((!data || !data.length) && typeof currentLat === "number" && typeof currentLng === "number") {
        showEmbeddedOpenChargeMap(currentLat, currentLng);
        renderStations([], currentLat, currentLng);
        return;
      }

      allStations = data;
      renderStations(allStations, currentLat, currentLng);
    })
    .catch(function (error) {
      console.error(error);
      if (typeof currentLat === "number" && typeof currentLng === "number") {
        locationStatus.textContent = "Nearby stations could not be loaded from free live sources.";
        showEmbeddedOpenChargeMap(currentLat, currentLng);
        renderStations([], currentLat, currentLng);
        return;
      }

      nearestStationsContainer.innerHTML = "";
      locationStatus.textContent = "Charging stations could not be loaded.";
      alert("Charging stations could not be loaded. Please check the backend.");
    });
}

function useLocation(lat, lng, label) {
  userLat = lat;
  userLng = lng;

  if (map) {
    map.setView([userLat, userLng], 13);
  }

  locationStatus.textContent =
    "Loading the " + maxNearestStations + " nearest charging stations for " + label + " within " + stationRadiusKm + " km.";

  if (map) {
    if (userMarker) {
      map.removeLayer(userMarker);
    }

    userMarker = L.marker([userLat, userLng])
      .addTo(map)
      .bindPopup(label)
      .openPopup();
  }

  loadStations(userLat, userLng);
}

function switchLocationMode(mode) {
  selectedLocationMode = mode || "live";
  syncLocationModeButtons();

  if (selectedLocationMode === "live") {
    startLiveLocationTracking();
    return;
  }

  if (liveLocationWatchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(liveLocationWatchId);
    liveLocationWatchId = null;
  }

  var savedLocation = savedLocations[selectedLocationMode];
  if (!savedLocation) {
    return;
  }

  useLocation(savedLocation.lat, savedLocation.lng, savedLocation.label);
}

function handleUniversalSearch() {
  var query = stationSearch ? stationSearch.value.trim() : "";
  if (!query) {
    if (selectedLocationMode !== "live" && navigator.geolocation) {
      startLiveLocationTracking();
      return;
    }
    renderStations(allStations, userLat, userLng);
    return;
  }

  if (selectedLocationMode !== "live" && navigator.geolocation) {
    startLiveLocationTracking();
    return;
  }

  locationStatus.textContent =
    "Showing nearest charging stations from your live location for \"" + query + "\".";
  renderStations(allStations, userLat, userLng);
}

function syncLocationModeButtons() {
  if (!locationModeButtons.length) {
    return;
  }

  Array.prototype.forEach.call(locationModeButtons, function (button) {
    var mode = button.getAttribute("data-location-mode") || "";
    if (mode === selectedLocationMode) {
      button.classList.add("active");
    } else {
      button.classList.remove("active");
    }
  });
}

function startLiveLocationTracking() {
  if (!navigator.geolocation) {
    locationStatus.textContent = "Geolocation is not supported in this browser.";
    loadStations();
    return;
  }

  locationStatus.textContent =
    "Tracking your live location and loading the " + maxNearestStations + " nearest charging stations.";

  if (liveLocationWatchId !== null) {
    navigator.geolocation.clearWatch(liveLocationWatchId);
    liveLocationWatchId = null;
  }

  liveLocationWatchId = navigator.geolocation.watchPosition(
    function (position) {
      selectedLocationMode = "live";
      syncLocationModeButtons();
      useLocation(position.coords.latitude, position.coords.longitude, "your live location");
    },
    function () {
      locationStatus.textContent = "Location permission blocked. Allow location access to view nearby stations.";
      loadStations();
    },
    {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 15000,
    }
  );
}

function renderStations(stations, currentLat, currentLng) {
  if (stationsLayer) {
    stationsLayer.clearLayers();
  }
  nearestStationsContainer.innerHTML = "";
  stationIndex = {};

  var hasLocation =
    typeof currentLat === "number" &&
    typeof currentLng === "number" &&
    !Number.isNaN(currentLat) &&
    !Number.isNaN(currentLng);

  var rankedStations = stations.map(function (station) {
    var distance = null;

    if (hasLocation) {
      distance = calculateDistance(currentLat, currentLng, station.lat, station.lng);
    }

    return {
      id: station.id,
      name: station.name,
      lat: station.lat,
      lng: station.lng,
      status: station.status,
      available_slots: station.available_slots,
      charging_power: station.charging_power,
      waiting_time: station.waiting_time,
      price_per_unit: station.price_per_unit,
      address: station.address || "",
      source: station.source || "db",
      charging_type: station.charging_type || "EV Charging",
      connector_summary: station.connector_summary || "Connector details unavailable",
      verification_note: station.verification_note || "",
      approximate: Boolean(station.approximate),
      distance: distance,
    };
  });

  if (hasLocation) {
    rankedStations.sort(function (a, b) {
      return a.distance - b.distance;
    });
  }

  var searchValue = normalizeSearchValue(stationSearch ? stationSearch.value : "");

  var visibleStations = rankedStations.filter(function (station) {
    var matchesSearch = true;
    if (searchValue) {
      var haystack = [
        station.name,
        station.address,
        station.charging_type,
        station.connector_summary,
      ]
        .join(" ")
        .toLowerCase();
      matchesSearch = haystack.indexOf(searchValue) !== -1;
    }

    return matchesSearch;
  });

  var displayedStations = visibleStations;
  if (hasLocation) {
    displayedStations = visibleStations.slice(0, maxNearestStations);
    locationStatus.textContent =
      "Showing the " +
      Math.min(displayedStations.length, maxNearestStations) +
      " nearest charging stations within " +
      stationRadiusKm +
      " km.";
  }

  if (hasLocation && !displayedStations.length) {
    locationStatus.textContent = "No charging stations matched your search.";
  }

  nearestStation = displayedStations.length ? displayedStations[0] : null;

  displayedStations.forEach(function (station, index) {
    stationIndex[String(station.id)] = station;

    var distanceText = station.distance !== null
      ? "<br>Distance: " + station.distance.toFixed(2) + " km"
      : "";

    var rankText = "";
    if (index === 0) {
      rankText = "<br><strong>Nearest Station</strong>";
    } else if (index === 1) {
      rankText = "<br><strong>Second Nearest</strong>";
    } else if (index === 2) {
      rankText = "<br><strong>Third Nearest</strong>";
    }

    var popupHtml =
      "<b>" + station.name + "</b>" +
      "<br>Status: " + station.status +
      "<br>Available Slots: " + station.available_slots +
      "<br>Power: " + station.charging_power +
      "<br>Charging Type: " + station.charging_type +
      "<br>Connectors: " + station.connector_summary +
      "<br>Source: " + station.source +
      (station.approximate ? "<br>Location: Approximate" : "") +
      (station.verification_note ? "<br>Note: " + station.verification_note : "") +
      (station.address ? "<br>" + station.address : "") +
      distanceText +
      rankText +
      "<br><button class='popup-btn' onclick='navigateToStation(" + station.lat + "," + station.lng + ")'>Navigate</button>" +
      "<button class='popup-btn' onclick='openGoogleMapsForStation(" + station.id + ")'>Open In Google Maps</button>" +
      "<button class='popup-btn' onclick='openStationDetails(" + station.id + ")'>Details</button>";

    if (stationsLayer) {
      L.marker([station.lat, station.lng]).addTo(stationsLayer).bindPopup(popupHtml);
    }
  });

  renderNearestStations((hasLocation ? displayedStations : visibleStations).filter(function (station) {
    if (!searchValue) {
      return true;
    }

    var haystack = [
      station.name,
      station.address,
      station.charging_type,
      station.connector_summary,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.indexOf(searchValue) !== -1;
  }));
}

function normalizeSearchValue(value) {
  var normalized = (value || "").trim().toLowerCase();
  if (searchTermsToIgnore[normalized]) {
    return "";
  }
  return normalized;
}

function showEmbeddedOpenChargeMap(currentLat, currentLng) {
  if (typeof currentLat !== "number" || typeof currentLng !== "number") {
    return;
  }
  hideEmbeddedOpenChargeMap();
  showMapNotice("Live embedded map may be blocked in some browsers. Use the Live Chargers button to open it in a new tab.");
  locationStatus.textContent += " Use Live Chargers to open the live fallback map.";
}

function hideEmbeddedOpenChargeMap() {
  if (openChargeMapFrame) {
    openChargeMapFrame.classList.remove("visible");
    openChargeMapFrame.src = "about:blank";
  }
  hideMapNotice();
}

function showMapNotice(message) {
  if (!mapNotice) {
    return;
  }

  mapNotice.textContent = message;
  mapNotice.classList.add("visible");
}

function hideMapNotice() {
  if (!mapNotice) {
    return;
  }

  mapNotice.textContent = "";
  mapNotice.classList.remove("visible");
}

function renderNearestStations(stations) {
  if (!stations.length) {
    nearestStationsContainer.innerHTML = "<p>No stations available right now.</p>";
    return;
  }

  nearestStationsContainer.innerHTML = stations
    .map(function (station, index) {
      var rankLabels = ["Nearest Station", "Second Nearest", "Third Nearest"];
      var distanceLabel = station.distance !== null
        ? station.distance.toFixed(2) + " km away"
        : "Distance unavailable";

      return (
        "<article class='station-card'>" +
        "<span class='station-pin'></span>" +
        "<div class='station-info'>" +
        "<p class='station-name'>" + station.name + "</p>" +
        "<p class='station-meta'>" + station.status + "</p>" +
        "<p class='station-meta'>" + distanceLabel + "</p>" +
        "<p class='station-meta'>" + station.charging_type + "</p>" +
        "<p class='station-meta'>Power: " + station.charging_power + "</p>" +
        (station.approximate ? "<p class='station-meta'>Approximate location</p>" : "") +
        "<p class='station-meta'>" + (station.address || rankLabels[index] || "Nearby Station") + "</p>" +
        "</div>" +
        "<div class='station-distance'>" + (rankLabels[index] || "Nearby") + "</div>" +
        "<div class='station-actions'>" +
        "<button class='mini-btn mini-primary' onclick='navigateToStation(" + station.lat + "," + station.lng + ")'>Navigate</button>" +
        "<button class='mini-btn mini-secondary' onclick='openStationDetails(" + station.id + ")'>Details</button>" +
        "</div>" +
        "</article>"
      );
    })
    .join("");
}

function navigateToStation(stationLat, stationLng) {
  if (userLat === null || userLng === null) {
    alert("Allow location access to draw the route.");
    return;
  }

  if (!map || typeof L.Routing === "undefined") {
    openGoogleMapsRoute({ lat: stationLat, lng: stationLng });
    return;
  }

  if (routingControl) {
    map.removeControl(routingControl);
  }

  routingControl = L.Routing.control({
    waypoints: [L.latLng(userLat, userLng), L.latLng(stationLat, stationLng)],
    lineOptions: {
      styles: [{ color: "blue", weight: 6 }],
    },
    routeWhileDragging: false,
    addWaypoints: false,
    draggableWaypoints: false,
    fitSelectedRoutes: true,
    show: false,
    createMarker: function (index, waypoint, total) {
      if (index === 0 && userMarker) {
        return userMarker;
      }

      var label = index === total - 1 ? "Charging Station" : "Waypoint";
      return L.marker(waypoint.latLng).bindPopup(label);
    },
  }).addTo(map);
}

window.navigateToStation = navigateToStation;
window.openGoogleMapsForStation = function (stationId) {
  var station = stationIndex[String(stationId)];
  if (!station) {
    return;
  }
  openGoogleMapsRoute(station);
};

window.openStationDetails = function (stationId) {
  var station = stationIndex[String(stationId)];
  if (station) {
    sessionStorage.setItem("selectedStation", JSON.stringify(station));
  }
  window.location.href = "/station-details.html?id=" + stationId;
};

function openGoogleMapsRoute(station) {
  if (!station) {
    return;
  }

  var destination = station.lat + "," + station.lng;
  var origin = userLat !== null && userLng !== null ? userLat + "," + userLng : "";
  var url = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(destination);

  if (origin) {
    url += "&origin=" + encodeURIComponent(origin);
  }

  window.open(url, "_blank");
}

function openExternalLiveChargers() {
  if (userLat === null || userLng === null) {
    window.open("https://www.google.com/maps/search/ev+charging+station+near+me", "_blank");
    return;
  }

  var googleSearchUrl =
    "https://www.google.com/maps/search/ev+charging+station/@"+
    encodeURIComponent(userLat) + "," + encodeURIComponent(userLng) + ",12z";

  window.open(googleSearchUrl, "_blank");
}

function calculateDistance(lat1, lon1, lat2, lon2) {
  var R = 6371;
  var dLat = ((lat2 - lat1) * Math.PI) / 180;
  var dLon = ((lon2 - lon1) * Math.PI) / 180;

  var a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
