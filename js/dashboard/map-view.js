import { bearingAt, positionAt, segmentAt } from "./geometry.js";

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const VEHICLE_COUNT = 24;
const VEHICLE_SPEEDS = Array.from({ length: VEHICLE_COUNT }, (_, index) => 4 + ((index * 7) % 9) * 0.55);

export function createMapPair(onMapPick, onSignalPick = () => {}) {
  const fixed = createMap("mapFixed", onMapPick);
  const greenwave = createMap("mapWave", onMapPick);
  synchronize(fixed.map, greenwave.map);

  const pair = {
    fixed,
    greenwave,
    route: null,
    origin: null,
    hospital: null,
    fitBounds(bounds, padding = 0.18) {
      fixed.map.fitBounds(bounds.pad(padding), { animate: false });
      greenwave.map.fitBounds(bounds.pad(padding), { animate: false });
    },
    fitIndia() {
      const bounds = L.latLngBounds([6.5, 68], [37.5, 97.5]);
      fixed.map.fitBounds(bounds, { animate: false });
      greenwave.map.fitBounds(bounds, { animate: false });
    },
    focus(point, zoom = 13) {
      fixed.map.setView(point, zoom, { animate: false });
      greenwave.map.setView(point, zoom, { animate: false });
    },
    setLocations(origin, hospital) {
      pair.origin = origin;
      pair.hospital = hospital;
      for (const world of [fixed, greenwave]) {
        world.locations.clearLayers();
        if (origin) world.locations.addLayer(makeLocationMarker(origin, "origin"));
        if (hospital) world.locations.addLayer(makeLocationMarker(hospital, "hospital"));
      }
    },
    setRoute(route) {
      pair.route = route;
      for (const world of [fixed, greenwave]) {
        world.routeLayers.clearLayers();
        world.signals.clearLayers();
        world.vehicles.clearLayers();
        world.signalMarkers = [];
        world.vehicleMarkers = [];
        world.signalStates = [];
        world.vehiclePhases = [];
        world.ambulanceMarker = null;
        world.ambulanceSegment = -1;
        if (!route) continue;
        const latlngs = route.coordinates.map(([lon, lat]) => [lat, lon]);
        const color = world.policy === "greenwave" ? "#25d79c" : "#fc7180";
        L.polyline(latlngs, { color: "#06101e", weight: 11, opacity: 0.88, lineCap: "round" }).addTo(world.routeLayers);
        L.polyline(latlngs, { color, weight: 5, opacity: 0.94, lineCap: "round" }).addTo(world.routeLayers);
        route.junctions.forEach((junction, index) => {
          const point = positionAt(route, junction.distance);
          const marker = L.marker(point, {
            icon: signalIcon(false),
            keyboard: true,
            title: `${junction.label} · indicative, not a mapped signal`
          }).addTo(world.signals);
          marker.bindTooltip(`${junction.label} · simulated signal candidate`);
          if (world.policy === "fixed") marker.on("click", () => onSignalPick(junction.id));
          world.signalMarkers.push(marker);
          world.signalStates[index] = null;
        });
        for (let index = 0; index < VEHICLE_COUNT; index += 1) {
          const phase = ((index / VEHICLE_COUNT) + 0.03) % 1;
          const marker = L.marker(positionAt(route, phase * route.distance), {
            icon: vehicleIcon(index),
            keyboard: false,
            interactive: false,
            zIndexOffset: 160 + index
          }).addTo(world.vehicles);
          world.vehicleMarkers.push(marker);
          world.vehiclePhases.push(phase);
        }
        world.ambulanceMarker = L.marker(latlngs[0], {
          icon: ambulanceIcon(0),
          keyboard: false,
          interactive: false,
          zIndexOffset: 1200
        }).addTo(world.routeLayers);
      }
      if (route) {
        pair.setLocations(pair.origin, pair.hospital);
        pair.fitBounds(L.latLngBounds(route.coordinates.map(([lon, lat]) => [lat, lon])));
      }
    },
    update(race) {
      if (!pair.route || !race) return;
      updateWorld(fixed, race.fixed, race.route);
      updateWorld(greenwave, race.greenwave, race.route);
    },
    resize() {
      fixed.map.invalidateSize({ pan: false });
      greenwave.map.invalidateSize({ pan: false });
    }
  };

  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(() => pair.resize());
    observer.observe(document.getElementById("mapFixed"));
    observer.observe(document.getElementById("mapWave"));
  }
  return pair;
}

function createMap(id, onMapPick) {
  const map = L.map(id, { zoomControl: false, preferCanvas: true, minZoom: 4, maxZoom: 19 }).setView([22.9, 78.5], 5);
  L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map);
  L.control.zoom({ position: "topright" }).addTo(map);

  const world = {
    map,
    policy: id === "mapWave" ? "greenwave" : "fixed",
    routeLayers: L.layerGroup().addTo(map),
    signals: L.layerGroup().addTo(map),
    vehicles: L.layerGroup().addTo(map),
    locations: L.layerGroup().addTo(map),
    signalMarkers: [],
    signalStates: [],
    vehicleMarkers: [],
    vehiclePhases: [],
    ambulanceMarker: null,
    ambulanceSegment: -1
  };
  map.on("click", event => onMapPick(event.latlng));
  return world;
}

function synchronize(first, second) {
  let synchronizing = false;
  const syncFrom = (source, destination) => {
    if (synchronizing) return;
    synchronizing = true;
    destination.setView(source.getCenter(), source.getZoom(), { animate: false });
    synchronizing = false;
  };
  first.on("moveend", () => syncFrom(first, second));
  second.on("moveend", () => syncFrom(second, first));
}

function updateWorld(mapWorld, world, route) {
  const signalStates = world.junctions;
  signalStates.forEach((signal, index) => {
    const active = signalIsOpen(world, signal);
    if (mapWorld.signalStates[index] === active) return;
    mapWorld.signalMarkers[index].setIcon(signalIcon(active));
    mapWorld.signalStates[index] = active;
  });

  mapWorld.vehicleMarkers.forEach((marker, index) => {
    const trackDistance = ((mapWorld.vehiclePhases[index] * route.distance + world.time * VEHICLE_SPEEDS[index]) % (route.distance * 2) + route.distance * 2) % (route.distance * 2);
    const distance = trackDistance <= route.distance ? trackDistance : route.distance * 2 - trackDistance;
    marker.setLatLng(positionAt(route, distance));
  });

  if (!mapWorld.ambulanceMarker) return;
  mapWorld.ambulanceMarker.setLatLng(positionAt(route, world.distance));
  const segment = segmentAt(route, world.distance);
  if (segment !== mapWorld.ambulanceSegment) {
    mapWorld.ambulanceMarker.setIcon(ambulanceIcon(bearingAt(route, world.distance)));
    mapWorld.ambulanceSegment = segment;
  }
}

function signalIsOpen(world, signal) {
  if (world.policy === "greenwave" && signal.requested) return true;
  if (world.time < signal.recoveryUntil) return false;
  if (world.policy === "commander" && signal.manualUntil > world.time) return true;
  return ((world.time + signal.phaseOffset) % 62) < 34;
}

function signalIcon(isGreen) {
  const html = `<span class="signal-node ${isGreen ? "is-green" : "is-red"}"></span>`;
  return L.divIcon({ className: "signal-div", html, iconSize: [18, 18], iconAnchor: [9, 9] });
}

function vehicleIcon(index) {
  const type = index % 9 === 0 ? "bus" : index % 5 === 0 ? "auto" : "car";
  const color = ["#d9e5f5", "#91acd0", "#e7b958", "#a9c5b2", "#d4d7de"][index % 5];
  const html = `<span class="vehicle-marker ${type}" style="--vehicle-color:${color};transform:rotate(${index % 7 * 4 - 12}deg)"></span>`;
  const size = type === "bus" ? [20, 32] : [17, 26];
  return L.divIcon({ className: "vehicle-div", html, iconSize: size, iconAnchor: [size[0] / 2, size[1] / 2] });
}

function ambulanceIcon(bearing) {
  return L.divIcon({
    className: "vehicle-div",
    html: `<span class="vehicle-marker ambulance" style="transform:rotate(${bearing}deg)"></span>`,
    iconSize: [25, 34],
    iconAnchor: [12, 17]
  });
}

function makeLocationMarker(location, type) {
  const isOrigin = type === "origin";
  const html = `<span class="location-marker ${isOrigin ? "origin-marker" : "hospital-marker"}">${isOrigin ? "A" : "+"}</span>`;
  const marker = L.marker([location.lat, location.lon], {
    icon: L.divIcon({ className: "location-div", html, iconSize: [28, 28], iconAnchor: [14, 14] }),
    title: location.name || (isOrigin ? "Incident location" : "Receiving hospital")
  });
  marker.bindTooltip(location.name || (isOrigin ? "Incident location" : "Receiving hospital"));
  return marker;
}
