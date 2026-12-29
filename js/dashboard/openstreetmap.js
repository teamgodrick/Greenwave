const SEARCH_ENDPOINT = "https://nominatim.openstreetmap.org/search";
const ROUTE_ENDPOINT = "https://router.project-osrm.org/route/v1/driving";
const OVERPASS_ENDPOINT = "https://overpass-api.de/api/interpreter";
let lastSearchAt = 0;

export async function searchPlaces(query, kind = "place") {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 3) throw new Error("Enter at least 3 characters to search.");
  const phrase = kind === "hospital" && !/\bhospital\b/i.test(cleanQuery)
    ? `${cleanQuery} hospital`
    : cleanQuery;
  await respectSearchRateLimit();
  let results = await requestPlaceSearch(cleanQuery);
  let matches = Array.isArray(results) && kind === "hospital" ? results.filter(isHospitalFeature) : results;
  if ((!Array.isArray(matches) || matches.length === 0) && phrase !== cleanQuery) {
    await respectSearchRateLimit();
    results = await requestPlaceSearch(phrase);
    matches = Array.isArray(results) ? results.filter(isHospitalFeature) : [];
  }
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error("No matching Indian location found. Try a nearby landmark or city.");
  }
  if (!Array.isArray(matches) || matches.length === 0) {
    throw new Error("No mapped hospital found for that search. Try the hospital's full name or a nearby landmark.");
  }
  return matches.map(result => ({
    lat: Number(result.lat),
    lon: Number(result.lon),
    name: result.name || result.display_name.split(",")[0],
    displayName: result.display_name,
    address: result.address || {}
  }));
}

async function requestPlaceSearch(query) {
  const parameters = new URLSearchParams({
    format: "jsonv2",
    addressdetails: "1",
    limit: "6",
    countrycodes: "in",
    q: query
  });
  const response = await fetch(`${SEARCH_ENDPOINT}?${parameters}`, {
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Place search is temporarily unavailable. Try again shortly.");
  return response.json();
}

export async function findMappedHospital(lat, lon, signal) {
  const radiusMeters = 100;
  const coordinate = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  const query = `[out:json][timeout:12];(node["amenity"="hospital"](around:${radiusMeters},${coordinate});way["amenity"="hospital"](around:${radiusMeters},${coordinate});relation["amenity"="hospital"](around:${radiusMeters},${coordinate});node["healthcare"="hospital"](around:${radiusMeters},${coordinate});way["healthcare"="hospital"](around:${radiusMeters},${coordinate});relation["healthcare"="hospital"](around:${radiusMeters},${coordinate}););out center tags;`;
  const controller = new AbortController();
  const abortRequest = () => controller.abort();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15000);
  signal?.addEventListener("abort", abortRequest, { once: true });

  try {
    const response = await fetch(OVERPASS_ENDPOINT, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({ data: query }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error("Hospital map lookup is temporarily unavailable. Try hospital search or retry.");
    const data = await response.json();
    const candidates = (Array.isArray(data.elements) ? data.elements : [])
      .map(element => {
        const pointLat = Number(element.lat ?? element.center?.lat);
        const pointLon = Number(element.lon ?? element.center?.lon);
        return {
          lat: pointLat,
          lon: pointLon,
          name: element.tags?.name || element.tags?.["name:en"] || "Mapped hospital",
          distanceMeters: distanceMeters(lat, lon, pointLat, pointLon)
        };
      })
      .filter(place => Number.isFinite(place.lat) && Number.isFinite(place.lon) && place.distanceMeters <= 250)
      .sort((first, second) => first.distanceMeters - second.distanceMeters);

    if (!candidates.length) {
      throw new Error(`No mapped hospital was found within ${radiusMeters} m of that point. Try another point or use hospital search.`);
    }

    const hospital = candidates[0];
    return {
      ...hospital,
      displayName: `${hospital.name} · OpenStreetMap`,
      address: {}
    };
  } catch (error) {
    if (timedOut) throw new Error("Hospital map lookup timed out. Try hospital search or retry the map pick.");
    throw error;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", abortRequest);
  }
}

export async function routeBetween(origin, hospital, signal) {
  const { route: googleRoute, fallbackReason } = await routeWithGoogle(origin, hospital, signal);
  if (googleRoute) return googleRoute;

  const coordinates = `${origin.lon},${origin.lat};${hospital.lon},${hospital.lat}`;
  const parameters = new URLSearchParams({
    alternatives: "3",
    overview: "full",
    geometries: "geojson",
    steps: "false"
  });
  const response = await fetch(`${ROUTE_ENDPOINT}/${coordinates}?${parameters}`, { signal });
  if (!response.ok) throw new Error("Road routing is unavailable right now. Please try again.");
  const data = await response.json();
  const routes = Array.isArray(data.routes)
    ? data.routes.filter(route => Array.isArray(route.geometry?.coordinates) && Number.isFinite(Number(route.duration)))
    : [];
  if (data.code !== "Ok" || !routes.length) {
    throw new Error("No drivable route was found between those locations.");
  }
  const fastest = routes.reduce((best, route) => Number(route.duration) < Number(best.duration) ? route : best);
  return {
    ...fastest,
    routeOptions: routes.length,
    provider: "osrm",
    trafficAware: false,
    closureAvoidanceGuaranteed: false,
    fallbackReason
  };
}

async function routeWithGoogle(origin, destination, signal) {
  if (window.location.protocol === "file:") {
    return { route: null, fallbackReason: "Google routing requires the Vercel API endpoint." };
  }
  const response = await fetch("/api/route", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ origin, destination }),
    signal
  });
  if ([404, 405, 501].includes(response.status)) {
    return { route: null, fallbackReason: "Google routing function not found; using OSRM." };
  }

  const result = await response.json();
  if (response.status === 503 && result.code === "GOOGLE_MAPS_NOT_CONFIGURED") {
    return { route: null, fallbackReason: "Google Maps routing is not configured; using OSRM." };
  }
  if (!response.ok) {
    throw new Error(result.error || "Google Maps route calculation failed. Please retry.");
  }
  if (!Array.isArray(result.geometry?.coordinates) || result.geometry.coordinates.length < 2) {
    throw new Error("Google Maps returned no usable road geometry.");
  }
  return { route: result, fallbackReason: "" };
}

function isHospitalFeature(feature) {
  return feature.type === "hospital" || feature.addresstype === "hospital";
}

function distanceMeters(firstLat, firstLon, secondLat, secondLon) {
  const radians = value => value * Math.PI / 180;
  const latitudeDelta = radians(secondLat - firstLat);
  const longitudeDelta = radians(secondLon - firstLon);
  const arc = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(firstLat)) * Math.cos(radians(secondLat)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

async function respectSearchRateLimit() {
  const wait = Math.max(0, 1000 - (Date.now() - lastSearchAt));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  lastSearchAt = Date.now();
}
