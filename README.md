# GreenWave — City Map + Emergency Corridor Prototype

This package combines the existing fixed-timer vs GreenWave corridor simulator with a city-wide map dispatch experience.

## Run

Open `index.html` in a modern browser, or serve this folder with any static web server. Internet access is required for map tiles, geocoding and route calculation.

- Main experience: `index.html`
- Existing A/B signal simulation: `simulator/index.html`

## Main experience

1. Use the location button to request the device's current location, or type an address/place in the origin field and press Enter.
2. Search a hospital or locality in the receiving-hospital field and select a result.
3. Calculate the route. GreenWave requests a drivable route from the OSRM demo routing service and draws it on an OpenStreetMap map.
4. Start movement to animate the ambulance marker along the returned route geometry.
5. Use the traffic overlay toggle to show/hide illustrative congestion segments.

Map clicks can also set an origin first and then a destination. The blue origin marker can be dragged to fine-tune the location.

## Important limitations (do not present as live operational capability)

- OpenStreetMap provides map data/tiles, not a verified live traffic feed.
- The coloured traffic overlay is deterministic illustrative data for the demo; it is not live congestion.
- Ambulance movement is route playback, not live GPS telemetry. True multi-device tracking needs a secure backend and a driver-side location publisher.
- The public Nominatim service is capacity-limited: keep user-triggered searches below one request per second, do not build autocomplete or bulk lookups, and retain the ability to switch providers. OSM standard tiles are best-effort and have no SLA; follow the tile policy and use a suitable hosted tile provider for a higher-traffic deployment. The public OSRM demo service is also not a production SLA.
- This prototype does not control real traffic signals and must not be used for real emergency dispatch or navigation.

## Services

- OpenStreetMap standard tiles and Nominatim geocoding
- OSRM public demo routing endpoint
- Leaflet map renderer

No API keys are embedded in this prototype. Browser geolocation generally requires HTTPS or localhost and explicit user permission.
