const GOOGLE_ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
const ROUTE_FIELD_MASK = "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline";

module.exports = async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ code: "METHOD_NOT_ALLOWED", error: "Use POST to request a route." });
  }

  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return response.status(503).json({
      code: "GOOGLE_MAPS_NOT_CONFIGURED",
      error: "Google Maps routing is not configured."
    });
  }

  const { origin, destination } = request.body || {};
  if (!isValidLocation(origin) || !isValidLocation(destination)) {
    return response.status(400).json({
      code: "INVALID_COORDINATES",
      error: "Provide valid origin and destination latitude/longitude coordinates."
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  let googleResponse;
  try {
    googleResponse = await fetch(GOOGLE_ROUTES_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": ROUTE_FIELD_MASK
      },
      body: JSON.stringify({
        origin: toWaypoint(origin),
        destination: toWaypoint(destination),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE_OPTIMAL",
        computeAlternativeRoutes: true,
        departureTime: new Date().toISOString()
      }),
      signal: controller.signal
    });
  } catch {
    return response.status(502).json({
      code: "GOOGLE_ROUTES_UNAVAILABLE",
      error: "Google Maps route calculation could not be reached. Please retry."
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!googleResponse.ok) {
    return response.status(502).json({
      code: "GOOGLE_ROUTES_FAILED",
      error: `Google Maps route calculation failed (HTTP ${googleResponse.status}). Check the Routes API, billing, and quota settings.`
    });
  }

  let data;
  try {
    data = await googleResponse.json();
  } catch {
    return response.status(502).json({
      code: "INVALID_GOOGLE_RESPONSE",
      error: "Google Maps returned an unreadable route response."
    });
  }

  const routes = Array.isArray(data.routes)
    ? data.routes
      .map(route => {
        const coordinates = decodePolyline(route.polyline?.encodedPolyline);
        const duration = Number.parseFloat(route.duration);
        if (!coordinates || !Number.isFinite(duration) || duration <= 0) return null;
        return {
          geometry: { coordinates },
          duration,
          distance: Number(route.distanceMeters)
        };
      })
      .filter(Boolean)
    : [];
  if (!routes.length) {
    return response.status(502).json({
      code: "NO_GOOGLE_ROUTE",
      error: "Google Maps did not return a usable road route for those locations."
    });
  }

  const fastest = routes.reduce((best, route) => route.duration < best.duration ? route : best);
  return response.status(200).json({
    ...fastest,
    routeOptions: routes.length,
    provider: "google",
    trafficAware: true,
    closureAvoidanceGuaranteed: false
  });
};

function isValidLocation(location) {
  return location
    && Number.isFinite(location.lat)
    && location.lat >= -90
    && location.lat <= 90
    && Number.isFinite(location.lon)
    && location.lon >= -180
    && location.lon <= 180;
}

function toWaypoint(location) {
  return {
    location: {
      latLng: {
        latitude: location.lat,
        longitude: location.lon
      }
    }
  };
}

function decodePolyline(encoded) {
  if (typeof encoded !== "string" || encoded.length === 0) return null;

  const coordinates = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;

  while (index < encoded.length) {
    const latitudeDelta = decodeComponent(encoded, index);
    if (!latitudeDelta) return null;
    index = latitudeDelta.index;
    const longitudeDelta = decodeComponent(encoded, index);
    if (!longitudeDelta) return null;
    index = longitudeDelta.index;
    latitude += latitudeDelta.value;
    longitude += longitudeDelta.value;
    coordinates.push([longitude / 1e5, latitude / 1e5]);
  }

  return coordinates.length >= 2 ? coordinates : null;
}

function decodeComponent(encoded, index) {
  let result = 0;
  let shift = 0;
  let value;
  do {
    if (index >= encoded.length) return null;
    value = encoded.charCodeAt(index) - 63;
    if (value < 0 || value > 63 || shift > 30) return null;
    index += 1;
    result |= (value & 0x1f) << shift;
    shift += 5;
  } while (value >= 0x20);

  return {
    value: result & 1 ? ~(result >> 1) : result >> 1,
    index
  };
}
