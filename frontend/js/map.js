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
var sourceLocation = document.getElementById("sourceLocation");
var isLeafletAvailable = typeof window.L !== "undefined";
var map = isLeafletAvailable ? L.map("map").setView(defaultCenter, 12) : null;
var liveLat = null;
var liveLng = null;
var distanceOriginLat = null;
var distanceOriginLng = null;
var liveLocationAvailable = false;
var sourceMarker = null;
var routingControl = null;
var stationsLayer = map ? L.layerGroup().addTo(map) : null;
var routePreviewLayer = map ? L.layerGroup().addTo(map) : null;
var liveLocationWatchId = null;
var nearestStation = null;
var stationIndex = {};
var allStations = [];
var allSearchableStations = [];
var selectedSource = "auto";
var maxNearestStations = 5;
var selectedDistanceOrigin = "live";
var customSourceLocation = null;
var geocodeCache = {};
var searchRequestId = 0;
var routeCache = {};
var sourceLabels = {
  live: "My Live Location",
  custom: "Custom Source",
  ichalkaranji: "Ichalkaranji",
  hupari: "Hupari",
  kolhapur: "Kolhapur",
  pune: "Pune",
  mumbai: "Mumbai",
  goa: "Goa",
  nagpur: "Nagpur",
  nashik: "Nashik",
  aurangabad: "Aurangabad",
};
var savedLocations = {
  ichalkaranji: { lat: 16.6914, lng: 74.4605, label: "Ichalkaranji" },
  hupari: { lat: 16.6177, lng: 74.4046, label: "Hupari" },
  kolhapur: { lat: 16.705, lng: 74.2433, label: "Kolhapur" },
  pune: { lat: 18.5204, lng: 73.8567, label: "Pune" },
  mumbai: { lat: 19.076, lng: 72.8777, label: "Mumbai" },
  goa: { lat: 15.4909, lng: 73.8278, label: "Goa" },
  nagpur: { lat: 21.1458, lng: 79.0882, label: "Nagpur" },
  nashik: { lat: 19.9975, lng: 73.7898, label: "Nashik" },
  aurangabad: { lat: 19.8762, lng: 75.3433, label: "Aurangabad" },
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
    if ((stationSearch.value || "").trim()) {
      handleUniversalSearch();
      return;
    }
    renderStations(allStations, distanceOriginLat, distanceOriginLng, { searchValue: "" });
  });
  stationSearch.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      event.preventDefault();
      handleUniversalSearch();
    }
  });
}

if (sourceLocation) {
  sourceLocation.addEventListener("focus", function () {
    if ((sourceLocation.value || "").trim() === sourceLabels.live) {
      sourceLocation.value = "";
    }
  });
  sourceLocation.addEventListener("change", function () {
    applyTypedSourceSelection(sourceLocation.value);
  });
  sourceLocation.addEventListener("input", function () {
    if (!(sourceLocation.value || "").trim()) {
      selectedDistanceOrigin = "live";
    }
  });
  sourceLocation.addEventListener("blur", function () {
    applyTypedSourceSelection(sourceLocation.value);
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
  var hasLocation =
    typeof currentLat === "number" &&
    typeof currentLng === "number" &&
    !Number.isNaN(currentLat) &&
    !Number.isNaN(currentLng);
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
      if (!hasLocation && source === "default-local") {
        locationStatus.textContent =
          "Location access is off, so nearest sorting is unavailable. Showing available charging stations. Allow location or choose a city chip for nearest results.";
      } else if (fallback) {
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
      if (!allSearchableStations.length && Array.isArray(data) && data.length) {
        allSearchableStations = data.slice();
      }

      if (stationSearch && (stationSearch.value || "").trim()) {
        handleUniversalSearch();
        return;
      }

      renderStations(allStations, currentLat, currentLng, { searchValue: "" });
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

function loadAllStationsForSearch() {
  if (allSearchableStations.length) {
    return Promise.resolve(allSearchableStations);
  }

  return fetch("/stations")
    .then(function (res) {
      if (!res.ok) {
        throw new Error("Failed to load searchable stations");
      }
      return res.json();
    })
    .then(function (data) {
      allSearchableStations = Array.isArray(data) ? data : [];
      return allSearchableStations;
    });
}

function hasCoordinates(lat, lng) {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    !Number.isNaN(lat) &&
    !Number.isNaN(lng)
  );
}

function getConfiguredSource() {
  if (selectedDistanceOrigin === "custom" && customSourceLocation) {
    return customSourceLocation;
  }

  if (selectedDistanceOrigin === "live") {
    if (hasCoordinates(liveLat, liveLng)) {
      return { lat: liveLat, lng: liveLng, label: "your live location", mode: "live" };
    }

    return { lat: null, lng: null, label: "your live location", mode: "live" };
  }

  var savedLocation = savedLocations[selectedDistanceOrigin];
  if (savedLocation) {
    return {
      lat: savedLocation.lat,
      lng: savedLocation.lng,
      label: savedLocation.label,
      mode: selectedDistanceOrigin,
    };
  }

  return { lat: null, lng: null, label: "selected source", mode: selectedDistanceOrigin };
}

function geocodePlace(query) {
  var normalized = normalizeSearchValue(query);
  if (!normalized) {
    return Promise.resolve(null);
  }

  if (geocodeCache[normalized]) {
    return Promise.resolve(geocodeCache[normalized]);
  }

  var requestQuery = normalized;
  if (requestQuery.indexOf("india") === -1) {
    requestQuery += ", India";
  }

  var url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q=" +
    encodeURIComponent(requestQuery);

  return fetch(url, {
    headers: {
      Accept: "application/json",
    },
  })
    .then(function (res) {
      if (!res.ok) {
        throw new Error("Failed to geocode place");
      }
      return res.json();
    })
    .then(function (data) {
      if (!Array.isArray(data) || !data.length) {
        geocodeCache[normalized] = null;
        return null;
      }

      var item = data[0];
      var resolved = {
        lat: Number(item.lat),
        lng: Number(item.lon),
        label: query.trim(),
        mode: "custom",
      };

      geocodeCache[normalized] = resolved;
      return resolved;
    })
    .catch(function () {
      return null;
    });
}

function getRouteCacheKey(source, destination) {
  if (!source || !destination) {
    return "";
  }

  return [
    source.lat.toFixed(4),
    source.lng.toFixed(4),
    destination.lat.toFixed(4),
    destination.lng.toFixed(4),
  ].join("|");
}

function fetchRouteGeometry(source, destination) {
  if (!source || !destination || !hasCoordinates(source.lat, source.lng) || !hasCoordinates(destination.lat, destination.lng)) {
    return Promise.resolve(null);
  }

  var cacheKey = getRouteCacheKey(source, destination);
  if (routeCache[cacheKey]) {
    return Promise.resolve(routeCache[cacheKey]);
  }

  var url =
    "https://router.project-osrm.org/route/v1/driving/" +
    encodeURIComponent(source.lng + "," + source.lat) +
    ";" +
    encodeURIComponent(destination.lng + "," + destination.lat) +
    "?overview=full&geometries=geojson";

  return fetch(url)
    .then(function (res) {
      if (!res.ok) {
        throw new Error("Failed to fetch route");
      }
      return res.json();
    })
    .then(function (data) {
      var route = data && data.routes && data.routes[0];
      var coordinates = route && route.geometry && route.geometry.coordinates;
      if (!coordinates || !coordinates.length) {
        routeCache[cacheKey] = null;
        return null;
      }

      var points = coordinates.map(function (coordinate) {
        return {
          lat: Number(coordinate[1]),
          lng: Number(coordinate[0]),
        };
      });

      var resolved = {
        points: points,
        distanceKm: route.distance ? route.distance / 1000 : null,
      };

      routeCache[cacheKey] = resolved;
      return resolved;
    })
    .catch(function () {
      return null;
    });
}

function parseSourceLocationValue(value) {
  var normalized = (value || "").trim().toLowerCase();
  if (!normalized) {
    return "live";
  }

  if (normalized === "my live location" || normalized === "live" || normalized === "my location") {
    return "live";
  }

  var matches = Object.keys(sourceLabels).find(function (key) {
    return sourceLabels[key].toLowerCase() === normalized;
  });

  if (matches) {
    return matches;
  }

  matches = Object.keys(sourceLabels).find(function (key) {
    return sourceLabels[key].toLowerCase().indexOf(normalized) !== -1;
  });

  return matches || null;
}

function parseDestinationLocationValue(value) {
  var normalized = normalizeSearchValue(value);
  if (!normalized) {
    return null;
  }

  var key = Object.keys(sourceLabels).find(function (item) {
    return item !== "live" && sourceLabels[item].toLowerCase() === normalized;
  });

  if (key && savedLocations[key]) {
    return savedLocations[key];
  }

  key = Object.keys(sourceLabels).find(function (item) {
    return item !== "live" && sourceLabels[item].toLowerCase().indexOf(normalized) !== -1;
  });

  return key && savedLocations[key] ? savedLocations[key] : null;
}

function applyTypedSourceSelection(value) {
  var parsed = parseSourceLocationValue(value);
  if (parsed) {
    customSourceLocation = null;
    switchDistanceOrigin(parsed);
    return;
  }

  var rawValue = (value || "").trim();
  if (!rawValue) {
    switchDistanceOrigin("live");
    return;
  }

  geocodePlace(rawValue).then(function (resolved) {
    if (!resolved) {
      locationStatus.textContent = 'Source "' + rawValue + '" not found.';
      nearestStationsContainer.innerHTML = "<p>Source not found.</p>";
      return;
    }

    customSourceLocation = resolved;
    selectedDistanceOrigin = "custom";
    syncSourceLocation();
    applyDistanceOrigin();
  });
}

function getDistanceOriginLabel() {
  return getConfiguredSource().label;
}

function calculateSegmentDistanceKm(pointLat, pointLng, startLat, startLng, endLat, endLng) {
  var avgLat = ((startLat + endLat + pointLat) / 3) * (Math.PI / 180);
  var kmPerLat = 111.32;
  var kmPerLng = 111.32 * Math.cos(avgLat);

  var sx = startLng * kmPerLng;
  var sy = startLat * kmPerLat;
  var ex = endLng * kmPerLng;
  var ey = endLat * kmPerLat;
  var px = pointLng * kmPerLng;
  var py = pointLat * kmPerLat;

  var dx = ex - sx;
  var dy = ey - sy;
  var lengthSquared = (dx * dx) + (dy * dy);
  var t = 0;

  if (lengthSquared > 0) {
    t = ((px - sx) * dx + (py - sy) * dy) / lengthSquared;
  }

  var clampedT = Math.max(0, Math.min(1, t));
  var closestX = sx + (clampedT * dx);
  var closestY = sy + (clampedT * dy);
  var distance = Math.sqrt(Math.pow(px - closestX, 2) + Math.pow(py - closestY, 2));

  return {
    corridorDistanceKm: distance,
    progress: clampedT,
  };
}

function calculateDistanceToRoute(pointLat, pointLng, routePoints) {
  if (!routePoints || routePoints.length < 2) {
    return null;
  }

  var bestMatch = null;
  var totalLength = 0;
  var prefixLengths = [0];

  for (var i = 1; i < routePoints.length; i += 1) {
    totalLength += calculateDistance(
      routePoints[i - 1].lat,
      routePoints[i - 1].lng,
      routePoints[i].lat,
      routePoints[i].lng
    );
    prefixLengths.push(totalLength);
  }

  for (var index = 1; index < routePoints.length; index += 1) {
    var segment = calculateSegmentDistanceKm(
      pointLat,
      pointLng,
      routePoints[index - 1].lat,
      routePoints[index - 1].lng,
      routePoints[index].lat,
      routePoints[index].lng
    );
    var segmentLength = calculateDistance(
      routePoints[index - 1].lat,
      routePoints[index - 1].lng,
      routePoints[index].lat,
      routePoints[index].lng
    );
    var routeProgressKm = prefixLengths[index - 1] + (segment.progress * segmentLength);

    if (!bestMatch || segment.corridorDistanceKm < bestMatch.corridorDistanceKm) {
      bestMatch = {
        corridorDistanceKm: segment.corridorDistanceKm,
        progress: totalLength > 0 ? routeProgressKm / totalLength : 0,
        routeProgressKm: routeProgressKm,
        totalLengthKm: totalLength,
      };
    }
  }

  return bestMatch;
}

function setDistanceOrigin(lat, lng, label) {
  distanceOriginLat = lat;
  distanceOriginLng = lng;

  if (map) {
    map.setView([distanceOriginLat, distanceOriginLng], 13);
  }

  locationStatus.textContent =
    "Loading the " + maxNearestStations + " nearest charging stations from " + label + " within " + stationRadiusKm + " km.";

  if (map) {
    if (sourceMarker) {
      map.removeLayer(sourceMarker);
    }

    sourceMarker = L.marker([distanceOriginLat, distanceOriginLng])
      .addTo(map)
      .bindPopup("Distance from: " + label)
      .openPopup();
  }

  loadStations(distanceOriginLat, distanceOriginLng);
}

function applyDistanceOrigin() {
  var source = getConfiguredSource();
  liveLocationAvailable = hasCoordinates(liveLat, liveLng);

  if (hasCoordinates(source.lat, source.lng)) {
    setDistanceOrigin(source.lat, source.lng, source.label);
    return;
  }

  locationStatus.textContent = "Waiting for source location. Select another source or allow live location.";
  loadStations();
}

function switchDistanceOrigin(mode) {
  selectedDistanceOrigin = mode || "live";
  if (selectedDistanceOrigin !== "custom") {
    customSourceLocation = null;
  }
  syncSourceLocation();
  applyDistanceOrigin();
}

function resolveDestinationLocation(query) {
  var fixedLocation = parseDestinationLocationValue(query);
  if (fixedLocation) {
    return Promise.resolve(fixedLocation);
  }

  return geocodePlace(query);
}

function handleUniversalSearch() {
  var query = stationSearch ? stationSearch.value.trim() : "";
  if (!query) {
    renderStations(allStations, distanceOriginLat, distanceOriginLng, { searchValue: "" });
    return;
  }

  searchRequestId += 1;
  var currentRequestId = searchRequestId;

  locationStatus.textContent =
    "Showing charging stations for \"" + query + "\" from " + getDistanceOriginLabel() + ".";
  var source = getConfiguredSource();
  Promise.all([loadAllStationsForSearch(), resolveDestinationLocation(query)])
    .then(function (results) {
      if (currentRequestId !== searchRequestId) {
        return;
      }

      if (!results[1]) {
        var normalizedQuery = normalizeSearchValue(query);
        var fallbackMatches = results[0].filter(function (station) {
          var haystack = [
            station.name,
            station.address,
            station.charging_type,
            station.connector_summary,
          ]
            .join(" ")
            .toLowerCase();
          return haystack.indexOf(normalizedQuery) !== -1;
        });

        if (!fallbackMatches.length) {
          nearestStationsContainer.innerHTML = "<p>Destination not found.</p>";
          locationStatus.textContent = 'Destination "' + query + '" not found.';
          if (stationsLayer) {
            stationsLayer.clearLayers();
          }
          nearestStation = null;
          stationIndex = {};
          return;
        }
      }

      return fetchRouteGeometry(source, results[1]).then(function (routeGeometry) {
        if (currentRequestId !== searchRequestId) {
          return;
        }

        renderStations(results[0], distanceOriginLat, distanceOriginLng, {
          searchValue: query,
          destinationLocation: results[1],
          routeGeometry: routeGeometry,
        });
      });
    })
    .catch(function (error) {
      console.error(error);
      if (currentRequestId !== searchRequestId) {
          return;
      }
      renderStations(allStations, distanceOriginLat, distanceOriginLng, { searchValue: query });
    });
}

function syncSourceLocation() {
  if (!sourceLocation) {
    return;
  }

  if (document.activeElement === sourceLocation) {
    return;
  }

  if (selectedDistanceOrigin === "custom" && customSourceLocation) {
    sourceLocation.value = customSourceLocation.label;
    return;
  }

  sourceLocation.value = sourceLabels[selectedDistanceOrigin] || sourceLabels.live;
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
      liveLat = position.coords.latitude;
      liveLng = position.coords.longitude;
      liveLocationAvailable = true;

      if (selectedDistanceOrigin === "live") {
        syncSourceLocation();
        applyDistanceOrigin();
      }
    },
    function () {
      liveLocationAvailable = false;
      liveLat = null;
      liveLng = null;

      if (selectedDistanceOrigin === "live") {
        locationStatus.textContent = "Location permission blocked. Choose a source chip like Hupari or Kolhapur to calculate distance.";
        loadStations();
      }
    },
    {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 15000,
    }
  );
}

function renderStations(stations, currentLat, currentLng, options) {
  options = options || {};
  if (stationsLayer) {
    stationsLayer.clearLayers();
  }
  if (routePreviewLayer) {
    routePreviewLayer.clearLayers();
  }
  nearestStationsContainer.innerHTML = "";
  stationIndex = {};

  var source = getConfiguredSource();
  var activeLat = hasCoordinates(currentLat, currentLng) ? currentLat : source.lat;
  var activeLng = hasCoordinates(currentLat, currentLng) ? currentLng : source.lng;
  var activeLabel = source.label;
  var hasLocation = hasCoordinates(activeLat, activeLng);

  var rankedStations = stations.map(function (station) {
    var distance = null;

    if (hasLocation) {
      distance = calculateDistance(activeLat, activeLng, station.lat, station.lng);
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

  var searchValue = normalizeSearchValue(
    Object.prototype.hasOwnProperty.call(options, "searchValue")
      ? options.searchValue
      : (stationSearch ? stationSearch.value : "")
  );
  var destinationLocation = hasLocation
    ? (options.destinationLocation || parseDestinationLocationValue(searchValue))
    : null;
  var routeGeometry = options.routeGeometry || null;
  var routeDistance = routeGeometry && routeGeometry.distanceKm
    ? routeGeometry.distanceKm
    : destinationLocation
      ? calculateDistance(activeLat, activeLng, destinationLocation.lat, destinationLocation.lng)
      : null;
  var corridorWidthKm = routeDistance !== null
    ? Math.max(15, Math.min(35, routeDistance * 0.08))
    : null;
  var textMatchedStations = rankedStations.filter(function (station) {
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
  var visibleStations = textMatchedStations;
  var usedRouteFilter = false;

  if (destinationLocation) {
    var routeCandidates = rankedStations;
    var destinationRadiusKm = Math.max(15, Math.min(35, (routeDistance || 0) * 0.08 || 20));

    if (routePreviewLayer && routeGeometry && routeGeometry.points && routeGeometry.points.length) {
      L.polyline(
        routeGeometry.points.map(function (point) {
          return [point.lat, point.lng];
        }),
        {
          color: "#1f5eff",
          weight: 5,
          opacity: 0.85,
        }
      ).addTo(routePreviewLayer);
    }

    visibleStations = routeCandidates.filter(function (station) {
      var routeMeta = routeGeometry && routeGeometry.points && routeGeometry.points.length >= 2
        ? calculateDistanceToRoute(station.lat, station.lng, routeGeometry.points)
        : calculateSegmentDistanceKm(
            station.lat,
            station.lng,
            activeLat,
            activeLng,
            destinationLocation.lat,
            destinationLocation.lng
          );
      var destinationDistance = calculateDistance(
        station.lat,
        station.lng,
        destinationLocation.lat,
        destinationLocation.lng
      );

      station.route_progress = routeMeta.progress;
      station.corridor_distance = routeMeta.corridorDistanceKm;
      station.destination_distance = destinationDistance;

      return (
        (routeMeta.progress >= 0 &&
          routeMeta.progress <= 1 &&
          routeMeta.corridorDistanceKm <= corridorWidthKm) ||
        destinationDistance <= destinationRadiusKm
      );
    });

    usedRouteFilter = visibleStations.length > 0;
    if (!visibleStations.length) {
      visibleStations = textMatchedStations;
    }
  }

  var displayedStations = visibleStations;
  if (hasLocation) {
    displayedStations = visibleStations.slice(0, maxNearestStations);
    locationStatus.textContent =
      "Showing the " +
      Math.min(displayedStations.length, maxNearestStations) +
      " nearest charging stations from " +
      activeLabel +
      (destinationLocation ? " to " + destinationLocation.label : "") +
      (destinationLocation && !usedRouteFilter ? " (showing closest matching stations)." : "") +
      (destinationLocation ? "." : " within " + stationRadiusKm + " km.");
  } else if (visibleStations.length) {
    locationStatus.textContent = "Showing charging stations. Select a valid source to calculate distance and route.";
  }

  if (hasLocation && !displayedStations.length) {
    locationStatus.textContent = destinationLocation
      ? "No charging stations found on the route from " + activeLabel + " to " + destinationLocation.label + "."
      : "No charging stations matched your search.";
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

  renderNearestStations(hasLocation ? displayedStations : visibleStations);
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
  var source = getConfiguredSource();
  if (!hasCoordinates(source.lat, source.lng)) {
    alert("Choose a valid source first to draw the route.");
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
    waypoints: [L.latLng(source.lat, source.lng), L.latLng(stationLat, stationLng)],
    lineOptions: {
      styles: [{ color: "blue", weight: 6 }],
    },
    routeWhileDragging: false,
    addWaypoints: false,
    draggableWaypoints: false,
    fitSelectedRoutes: true,
    show: false,
    createMarker: function (index, waypoint, total) {
      if (index === 0 && sourceMarker) {
        return sourceMarker;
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

  var source = getConfiguredSource();
  var destination = station.lat + "," + station.lng;
  var origin = hasCoordinates(source.lat, source.lng)
    ? source.lat + "," + source.lng
    : "";
  var url = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(destination);

  if (origin) {
    url += "&origin=" + encodeURIComponent(origin);
  }

  window.open(url, "_blank");
}

function openExternalLiveChargers() {
  var source = getConfiguredSource();
  if (!hasCoordinates(source.lat, source.lng)) {
    window.open("https://www.google.com/maps/search/ev+charging+station+near+me", "_blank");
    return;
  }

  var googleSearchUrl =
    "https://www.google.com/maps/search/ev+charging+station/@"+
    encodeURIComponent(source.lat) + "," + encodeURIComponent(source.lng) + ",12z";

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

syncSourceLocation();
