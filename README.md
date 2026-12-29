# GreenWave Next — City Dispatch + Top-Down Corridor View

A browser-based prototype combining city-map dispatch, road routing, ambulance route playback, and the GreenWave signal-control simulator.

## Run

Serve this folder using a local web server (for example, VS Code Live Server) or deploy it as a static site on Vercel/Netlify. Open `index.html`. Internet access is required for map tiles, place search and route calculation. Browser geolocation requires HTTPS or localhost and user permission.

- Main dispatch experience: `index.html`
- Fixed-timer vs GreenWave signal simulator: `simulator/index.html`
- Quick demo: open `simulator/index.html?demo=1` to start the seeded rush-hour comparison immediately.

## Main workflow

1. Use the location button to request device GPS, search an incident location, or click the map to set an origin.
2. Search for a receiving hospital and select a result, or click the map to set a destination.
3. Calculate the road route. The application requests driving directions from the OSRM demo routing endpoint and draws the returned road geometry.
4. Start movement to animate the ambulance along the route.
5. Toggle the top-down vehicle layer, illustrative congestion bands, or ambulance follow mode. Route animation uses precomputed segment distances so vehicle positions can be updated without rescanning the entire route on every frame.
6. The map HUD displays the simulated vehicle count, demo speed, route progress and remaining route junction markers.

## What the map layers mean

- **Road map:** OpenStreetMap road data.
- **Recommended route:** road geometry returned by OSRM.
- **Ambulance:** route playback marker, not a connected real ambulance.
- **Cars, autos and buses:** top-down vehicle sprites moving along the selected route as a visual simulation.
- **Junction markers:** indicative points along the route for demonstrating signal-priority concepts; they are not surveyed or guaranteed physical signal locations.
- **Traffic bands:** illustrative congestion levels, not a verified live traffic feed.

## Important operational limitations

This is a hackathon demonstration, not an emergency dispatch or navigation product. It does not access municipal traffic cameras, verified real-time traffic, live ambulance telemetry, hospital capacity, or actual signal controllers. Never use the prototype to direct a real emergency response.

Public OSM tiles, Nominatim geocoding and the OSRM demo server are community/demo services with usage policies and no production availability guarantee. For a public deployment, choose a suitable hosted map/routing provider, comply with its terms, add request throttling/caching, and provide a fallback. A real multi-device ambulance tracker would require a secure backend, authenticated driver-side location publishing, consent, access controls and reliable update delivery.

## Project structure

- `index.html`, `style.css`, `js/app.js`: city dispatch and map experience.
- `simulator/`: existing A/B traffic signal simulator.
