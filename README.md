# GreenWave

GreenWave is a browser-based ambulance corridor simulator. It compares a fixed-timer baseline with a deterministic signal-pre-emption model on the same road route and seeded traffic.

## Run locally

Serve the repository root with VS Code Live Server, `python -m http.server`, or another static HTTP server, then open `index.html`. The application uses OpenStreetMap-based tiles and public geocoding/routing demo endpoints, so those map features require an internet connection.

## Main experience

- Choose a quick Bengaluru, Hyderabad, or Warangal corridor, or search for any incident location and receiving hospital in India.
- Confirm an incident start selected on either map; a map-picked destination is accepted only when OpenStreetMap reports a nearby hospital feature. Hospital search remains available.
- On Vercel, use Google Routes API traffic-aware route alternatives and select the fastest returned option; fall back to a clearly labeled OSRM estimate only when the Google function or key is unavailable.
- Compare two synchronized road maps with identical starting traffic and separate signal policies.
- Watch simulated traffic and ambulance movement in the maps and in the full-route overhead projection.
- Inspect the journey/signal time-space diagrams, stops, standing time, cross-traffic wait, and GreenWave decision feed.
- Select traffic and weather scenarios, change simulation speed, and view the automatic comparison when both simulated ambulances arrive.

## Pages and modules

| Path | Responsibility |
| --- | --- |
| `index.html`, `style.css` | Responsive corridor simulator and comparison dashboard |
| `js/dashboard/app.js` | Page controls, route selection, animation loop, and telemetry |
| `api/route.js` | Server-side Google Routes API proxy; keeps the API key out of browser code |
| `js/dashboard/openstreetmap.js` | Nominatim search, Overpass hospital checks, and Google/OSRM routing |
| `js/dashboard/geometry.js` | Route-distance indexing, interpolation, and indicative junction sampling |
| `js/dashboard/simulation.js` | Deterministic fixed-timer and GreenWave simulation models |
| `js/dashboard/map-view.js` | Synchronized Leaflet map views, road routes, signal and vehicle markers |
| `js/dashboard/camera.js` | Canvas-rendered top-down simulated ambulance camera |
| `js/dashboard/timeline.js` | Canvas time-space diagrams for ambulance position and signal phases |
| `dispatch/` | Separate location and hospital route-finder page |
| `simulator/` | Small 15-junction grid sandbox for exercising the original signal logic |

## Data and safety limits

Road geometry and map tiles use OpenStreetMap-based public services. In a Vercel deployment, route planning uses Google Routes API `TRAFFIC_AWARE_OPTIMAL` routing and selects the lowest reported duration among returned alternatives. Google considers current traffic conditions and may account for reported road conditions, but closure avoidance is not guaranteed; OSRM fallback estimates do not use live traffic or closure data. The Google API key must be configured as the server-side `GOOGLE_MAPS_API_KEY` environment variable in Vercel, with the Routes API enabled and billing/quota configured. Restrict the key to the Routes API and set usage quotas. Google routes are labeled with attribution in the UI.

Map-picked hospitals are checked against nearby OpenStreetMap `amenity=hospital` / `healthcare=hospital` features, which may be incomplete or out of date; use of a search result or preset is not proof of current operation. Place search and route planning are best-effort demonstrations with no availability guarantee. The simulator synthesizes vehicle arrivals, queues, speeds, signal phases, overhead route views, and candidate junctions. Candidate junctions are sampled along the route and are **not verified physical traffic signals**.

The project does not connect to CCTV, live traffic feeds, ambulance devices, hospital capacity systems, or municipal signal controllers. It is not suitable for dispatching or directing a real emergency response. Future provider adapters would still require an authorized data source, privacy and security controls, safety validation, and regulatory approval; this repository only demonstrates the simulation.

Respect the usage policies of public OSM tile, Nominatim, and OSRM services. The public OSM tile service is not an unlimited production map host. A public or operational deployment should select supported providers, implement caching/rate limits and availability handling, and avoid sending sensitive patient or location data to unapproved services.
