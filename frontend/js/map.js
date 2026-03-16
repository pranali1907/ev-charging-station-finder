var defaultCenter = [19.076, 72.8777];
var stationRadiusKm = 20;
var openChargeMapApiKey = "d6f69271-e787-4dbc-805e-333f8c2a88c6";

var map = L.map("map").setView(defaultCenter, 12);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

var userLat = null;
var userLng = null;
var userMarker = null;
var routingControl = null;
var stationsLayer = L.layerGroup().addTo(map);
var nearestStationsContainer = document.getElementById("nearestStations");
var locationStatus = document.getElementById("locationStatus");
var stationSearch = document.getElementById("stationSearch");
var openChargeMapFrame = document.getElementById("openChargeMapFrame");
var navigateNearestBtn = document.getElementById("navigateNearestBtn");
var openLiveMapBtn = document.getElementById("openLiveMapBtn");
var backHomeBtn = document.getElementById("backHomeBtn");
var nearestStation = null;
var stationIndex = {};
var allStations = [];
var selectedSource = "openchargemap";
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
}

if (navigator.geolocation) {
  navigator.geolocation.getCurrentPosition(
    function (position) {
      userLat = position.coords.latitude;
      userLng = position.coords.longitude;

      map.setView([userLat, userLng], 14);
      locationStatus.textContent =
        "Live location detected. Showing the nearest charging stations within " +
        stationRadiusKm +
        " km.";

      userMarker = L.marker([userLat, userLng])
        .addTo(map)
        .bindPopup("Your Location")
        .openPopup();

      loadStations(userLat, userLng);
    },
    function () {
      locationStatus.textContent =
        "Location permission blocked. Showing all charging stations without nearest ranking.";
      loadStations();
    }
  );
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
        fetchBrowserFallbackStations(currentLat, currentLng);
        return;
      }

      allStations = data;
      renderStations(allStations, currentLat, currentLng);
    })
    .catch(function (error) {
      console.error(error);
      if (typeof currentLat === "number" && typeof currentLng === "number") {
        fetchBrowserFallbackStations(currentLat, currentLng);
        return;
      }

      nearestStationsContainer.innerHTML = "";
      locationStatus.textContent = "Charging stations could not be loaded.";
      alert("Charging stations could not be loaded. Please check the backend.");
    });
}

function fetchBrowserFallbackStations(currentLat, currentLng) {
  fetchBrowserFallbackStationsForRadius(currentLat, currentLng, [20, 50, 100], 0);
}

function fetchBrowserFallbackStationsForRadius(currentLat, currentLng, radii, index) {
  var currentRadius = radii[index];
  var browserUrl =
    "https://api.openchargemap.io/v3/poi/?output=json" +
    "&countrycode=IN" +
    "&latitude=" + encodeURIComponent(currentLat) +
    "&longitude=" + encodeURIComponent(currentLng) +
    "&distance=" + encodeURIComponent(currentRadius) +
    "&distanceunit=KM" +
    "&maxresults=20" +
    "&compact=true&verbose=false" +
    "&key=" + encodeURIComponent(openChargeMapApiKey);

  locationStatus.textContent =
    "Backend returned no live stations. Trying browser-side Open Charge Map fallback within " +
    currentRadius +
    " km.";

  fetch(browserUrl)
    .then(function (res) {
      if (!res.ok) {
        throw new Error("Browser fallback failed");
      }
      return res.json();
    })
    .then(function (items) {
      hideEmbeddedOpenChargeMap();

      allStations = (items || []).map(function (item, index) {
        var address = item.AddressInfo || {};
        var connections = item.Connections || [];
        var chargingTypes = connections
          .map(function (connection) {
            var connectionType = connection.ConnectionType || {};
            return connectionType.Title || "";
          })
          .filter(Boolean);

        return {
          id: 5000000 + index + 1,
          name: address.Title || "Charging Station " + (index + 1),
          lat: address.Latitude,
          lng: address.Longitude,
          status: (item.StatusType && item.StatusType.Title) || "Available",
          available_slots: connections.length || 1,
          charging_power: 30,
          waiting_time: 0,
          price_per_unit: 18,
          address: address.AddressLine1 || address.Town || "",
          source: "browser-openchargemap",
          charging_type: chargingTypes.slice(0, 3).join(", ") || "EV Charging",
          connector_summary: (connections.length || 1) + " connector(s)",
        };
      }).filter(function (station) {
        return typeof station.lat === "number" && typeof station.lng === "number";
      });

      if (!allStations.length) {
        if (index < radii.length - 1) {
          fetchBrowserFallbackStationsForRadius(currentLat, currentLng, radii, index + 1);
          return;
        }

        locationStatus.textContent =
          "No charging stations were found within " + currentRadius + " km of your location.";
        showEmbeddedOpenChargeMap(currentLat, currentLng);
        renderStations([], currentLat, currentLng);
        return;
      }

      locationStatus.textContent =
        "Showing live nearby charging stations from browser fallback within " +
        currentRadius +
        " km.";
      renderStations(allStations, currentLat, currentLng);
    })
    .catch(function () {
      if (index < radii.length - 1) {
        fetchBrowserFallbackStationsForRadius(currentLat, currentLng, radii, index + 1);
        return;
      }

      locationStatus.textContent =
        "No charging stations were found from backend or browser fallback. Showing Open Charge Map live view.";
      showEmbeddedOpenChargeMap(currentLat, currentLng);
      renderStations([], currentLat, currentLng);
    });
}

function renderStations(stations, currentLat, currentLng) {
  stationsLayer.clearLayers();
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

  if (hasLocation && !visibleStations.length) {
    locationStatus.textContent = "No charging stations matched your search.";
  }

  nearestStation = visibleStations.length ? visibleStations[0] : null;

  visibleStations.forEach(function (station, index) {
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
      (station.address ? "<br>" + station.address : "") +
      distanceText +
      rankText +
      "<br><button class='popup-btn' onclick='navigateToStation(" + station.lat + "," + station.lng + ")'>Navigate</button>" +
      "<button class='popup-btn' onclick='openGoogleMapsForStation(" + station.id + ")'>Open In Google Maps</button>" +
      "<button class='popup-btn' onclick='openStationDetails(" + station.id + ")'>Details</button>";

    L.marker([station.lat, station.lng]).addTo(stationsLayer).bindPopup(popupHtml);
  });

  renderNearestStations((hasLocation ? rankedStations : visibleStations).filter(function (station) {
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

  var src =
    "https://map.openchargemap.io/?latitude=" +
    encodeURIComponent(currentLat) +
    "&longitude=" +
    encodeURIComponent(currentLng) +
    "&zoom=11";

  openChargeMapFrame.src = src;
  openChargeMapFrame.classList.add("visible");
  locationStatus.textContent += " Showing Open Charge Map live fallback.";
}

function hideEmbeddedOpenChargeMap() {
  openChargeMapFrame.classList.remove("visible");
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
