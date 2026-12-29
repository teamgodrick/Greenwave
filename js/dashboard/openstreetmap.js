const SEARCH_ENDPOINT = "https://nominatim.openstreetmap.org/search";
const ROUTE_ENDPOINT = "https://router.project-osrm.org/route/v1/driving";
let lastSearchAt = 0;

export async function searchPlaces(query, kind = "place") {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 3) throw new Error("Enter at least 3 characters to search.");
  await respectSearchRateLimit();

  const phrase = kind === "hospital" && !/\bhospital\b/i.test(cleanQuery)
    ? `${cleanQuery} hospital`
    : cleanQuery;
  const parameters = new URLSearchParams({
    format: "jsonv2",
    addressdetails: "1",
    limit: "6",
    countrycodes: "in",
    q: phrase
  });
  const response = await fetch(`${SEARCH_ENDPOINT}?${parameters}`, {
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Place search is temporarily unavailable. Try again shortly.");

  const results = await response.json();
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error("No matching Indian location found. Try a nearby landmark or city.");
  }
  return results.map(result => ({
    lat: Number(result.lat),
    lon: Number(result.lon),
    name: result.name || result.display_name.split(",")[0],
    displayName: result.display_name,
    address: result.address || {}
  }));
}

export async function routeBetween(origin, hospital, signal) {
  const coordinates = `${origin.lon},${origin.lat};${hospital.lon},${hospital.lat}`;
  const parameters = new URLSearchParams({
    overview: "full",
    geometries: "geojson",
    steps: "false"
  });
  const response = await fetch(`${ROUTE_ENDPOINT}/${coordinates}?${parameters}`, { signal });
  if (!response.ok) throw new Error("Road routing is unavailable right now. Please try again.");
  const data = await response.json();
  if (data.code !== "Ok" || !data.routes?.length) {
    throw new Error("No drivable route was found between those locations.");
  }
  return data.routes[0];
}

async function respectSearchRateLimit() {
  const wait = Math.max(0, 1000 - (Date.now() - lastSearchAt));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  lastSearchAt = Date.now();
}
