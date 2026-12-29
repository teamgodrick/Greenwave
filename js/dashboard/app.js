import { drawSirenCamera } from "./camera.js";
import { bearingAt, positionAt, prepareRoute } from "./geometry.js";
import { routeBetween, searchPlaces } from "./openstreetmap.js";
import { createRace, getSignalStates, getWorldMetrics, requestManualGreen, stepRace } from "./simulation.js";
import { drawTimeline, snapshot } from "./timeline.js";
import { createMapPair } from "./map-view.js";

const PRESETS = {
  bengaluru: {
    city: "Bengaluru",
    origin: { lat: 12.9174, lon: 77.6230, name: "Silk Board Flyover", displayName: "Silk Board Flyover, Bengaluru", address: { city: "Bengaluru" } },
    hospital: { lat: 12.9431, lon: 77.5950, name: "NIMHANS", displayName: "NIMHANS, Bengaluru", address: { city: "Bengaluru" } }
  },
  hyderabad: {
    city: "Hyderabad",
    origin: { lat: 17.4310, lon: 78.4070, name: "Jubilee Hills", displayName: "Jubilee Hills, Hyderabad", address: { city: "Hyderabad" } },
    hospital: { lat: 17.4214, lon: 78.4983, name: "Gandhi Hospital", displayName: "Gandhi Hospital, Hyderabad", address: { city: "Hyderabad" } }
  },
  warangal: {
    city: "Warangal",
    origin: { lat: 18.0008, lon: 79.5603, name: "Hanamkonda", displayName: "Hanamkonda, Warangal", address: { city: "Warangal" } },
    hospital: { lat: 17.9993, lon: 79.5912, name: "MGM Hospital", displayName: "MGM Hospital, Warangal", address: { city: "Warangal" } }
  }
};

const $ = id => document.getElementById(id);
const state = {
  origin: PRESETS.bengaluru.origin,
  hospital: PRESETS.bengaluru.hospital,
  route: null,
  race: null,
  seed: 41,
  speed: 8,
  mode: "fixed",
  mapPick: null,
  cameraVisible: true,
  running: false,
  paused: false,
  rafId: 0,
  lastFrame: 0,
  accumulator: 0,
  simulatedSeconds: 0,
  lastSnapshot: -1,
  lastRender: 0,
  historyFixed: [],
  historyWave: [],
  routeController: null
};

const mapPair = createMapPair(handleMapPick, handleManualSignal);
mapPair.setLocations(state.origin, state.hospital);
bindControls();
setStatus("Loading the Bengaluru demo corridor…");
loadRoute();

function bindControls() {
  $("originSearchButton").addEventListener("click", () => searchLocation("origin"));
  $("hospitalSearchButton").addEventListener("click", () => searchLocation("hospital"));
  $("originSearch").addEventListener("keydown", event => {
    if (event.key === "Enter") searchLocation("origin");
  });
  $("hospitalSearch").addEventListener("keydown", event => {
    if (event.key === "Enter") searchLocation("hospital");
  });
  $("pickOrigin").addEventListener("click", () => chooseMapTarget("origin"));
  $("pickHospital").addEventListener("click", () => chooseMapTarget("hospital"));
  $("calculateRoute").addEventListener("click", loadRoute);
  $("corridorPreset").addEventListener("change", selectPreset);
  $("trafficPreset").addEventListener("change", resetRace);
  $("weatherPreset").addEventListener("change", resetRace);
  $("launchRace").addEventListener("click", startRace);
  $("pauseRace").addEventListener("click", togglePause);
  $("resetRace").addEventListener("click", resetRace);
  $("newTraffic").addEventListener("click", () => {
    state.seed += 17;
    resetRace();
  });
  $("repeatBenchmark").addEventListener("click", () => {
    state.seed += 17;
    resetRace();
    startRace();
  });
  $("sirenCamToggle").addEventListener("change", event => {
    state.cameraVisible = event.target.checked;
    document.querySelectorAll(".siren-cam,.camera-label").forEach(element => {
      element.hidden = !state.cameraVisible;
    });
  });
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    document.querySelectorAll("[data-mode]").forEach(option => option.classList.toggle("selected", option === button));
    updateModeLabels();
    resetRace();
  }));
  document.querySelectorAll("[data-speed]").forEach(button => button.addEventListener("click", () => {
    state.speed = Number(button.dataset.speed);
    document.querySelectorAll("[data-speed]").forEach(option => option.classList.toggle("selected", option === button));
  }));
}

async function searchLocation(kind) {
  const input = $(kind === "origin" ? "originSearch" : "hospitalSearch");
  const results = $(kind === "origin" ? "originResults" : "hospitalResults");
  showSearchMessage(results, "Searching OpenStreetMap…");
  try {
    const matches = await searchPlaces(input.value, kind);
    results.replaceChildren(...matches.map(match => makeSearchButton(match, kind, results)));
  } catch (error) {
    showSearchMessage(results, error.message);
  }
}

function makeSearchButton(place, kind, results) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "search-result";
  button.setAttribute("role", "option");
  const title = document.createElement("span");
  title.textContent = place.name;
  const detail = document.createElement("small");
  detail.textContent = place.displayName;
  button.append(title, detail);
  button.addEventListener("click", () => {
    stopRace();
    if (kind === "origin") {
      state.origin = place;
      $("originSearch").value = place.displayName;
    } else {
      state.hospital = place;
      $("hospitalSearch").value = place.displayName;
    }
    results.replaceChildren();
    state.route = null;
    state.race = null;
    mapPair.setRoute(null);
    mapPair.setLocations(state.origin, state.hospital);
    mapPair.focus([place.lat, place.lon]);
    updateRouteLabels();
    setStatus("Locations set. Load the road corridor to start comparing signals.");
    setButtonsForRoute(false);
  });
  return button;
}

function showSearchMessage(container, message) {
  const item = document.createElement("div");
  item.className = "search-message";
  item.textContent = message;
  container.replaceChildren(item);
}

function selectPreset() {
  const preset = PRESETS[$("corridorPreset").value];
  if (!preset) return;
  state.origin = preset.origin;
  state.hospital = preset.hospital;
  $("originSearch").value = preset.origin.displayName;
  $("hospitalSearch").value = preset.hospital.displayName;
  $("originResults").replaceChildren();
  $("hospitalResults").replaceChildren();
  mapPair.setLocations(state.origin, state.hospital);
  setStatus(`Loading ${preset.city} road corridor…`);
  loadRoute();
}

function chooseMapTarget(target) {
  state.mapPick = target;
  $("pickOrigin").classList.toggle("selected", target === "origin");
  $("pickHospital").classList.toggle("selected", target === "hospital");
  setStatus(`Click either map to place the ${target === "origin" ? "incident" : "receiving hospital"}.`);
}

function handleMapPick(point) {
  stopRace();
  let target = state.mapPick;
  if (!target) target = state.origin ? "hospital" : "origin";
  const place = {
    lat: point.lat,
    lon: point.lng,
    name: target === "origin" ? "Map-selected incident" : "Map-selected hospital",
    displayName: `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`,
    address: {}
  };
  if (target === "origin") {
    state.origin = place;
    $("originSearch").value = place.displayName;
  } else {
    state.hospital = place;
    $("hospitalSearch").value = place.displayName;
  }
  state.mapPick = null;
  $("pickOrigin").classList.remove("selected");
  $("pickHospital").classList.remove("selected");
  state.route = null;
  state.race = null;
  mapPair.setRoute(null);
  mapPair.setLocations(state.origin, state.hospital);
  updateRouteLabels();
  setStatus("Map location set. Load corridor to calculate its road route.");
  setButtonsForRoute(false);
}

function handleManualSignal(junctionId) {
  if (state.mode !== "commander" || !state.race || state.race.fixed.completed) return;
  if (requestManualGreen(state.race.fixed, junctionId)) {
    renderFeed();
    mapPair.update(state.race);
  }
}

async function loadRoute() {
  if (!state.origin || !state.hospital) {
    setStatus("Choose an incident location and a receiving hospital first.", true);
    return;
  }
  stopRace();
  state.routeController?.abort();
  state.routeController = new AbortController();
  $("calculateRoute").disabled = true;
  $("calculateRoute").textContent = "Finding road route…";
  setStatus("Requesting a drivable route from OpenStreetMap-based routing…");
  try {
    const route = prepareRoute(await routeBetween(state.origin, state.hospital, state.routeController.signal));
    state.route = route;
    mapPair.setLocations(state.origin, state.hospital);
    mapPair.setRoute(route);
    updateRouteLabels();
    resetRace();
    setStatus(`${route.junctions.length} indicative signal candidates along ${(route.distance / 1000).toFixed(1)} km. Ready to race.`);
  } catch (error) {
    if (error.name !== "AbortError") {
      state.route = null;
      state.race = null;
      mapPair.setRoute(null);
      setButtonsForRoute(false);
      setStatus(error.message, true);
    }
  } finally {
    $("calculateRoute").disabled = false;
    $("calculateRoute").innerHTML = 'Load corridor <b>→</b>';
  }
}

function updateRouteLabels() {
  const originCity = cityName(state.origin);
  const hospitalName = state.hospital?.name || "Receiving hospital";
  const routeTitle = `${state.origin?.name || "Incident"} → ${hospitalName}`;
  $("routeHeading").textContent = routeTitle;
  $("fixedMapName").textContent = originCity;
  $("waveMapName").textContent = originCity;
  if (state.route) {
    $("routeMeta").textContent = `${(state.route.distance / 1000).toFixed(1)} km · ${state.route.junctions.length} indicative signal candidates · ${formatClock(state.route.duration)} road estimate`;
  } else {
    $("routeMeta").textContent = `${originCity} · choose any location in India or select a quick corridor`;
  }
}

function cityName(place) {
  const address = place?.address || {};
  return address.city || address.town || address.village || address.municipality || address.county || address.state || "India";
}

function resetRace() {
  stopRace();
  if (!state.route) return;
  state.race = createRace(state.route, {
    traffic: $("trafficPreset").value,
    weather: $("weatherPreset").value,
    seed: state.seed,
    commanderMode: state.mode === "commander"
  });
  state.historyFixed = [];
  state.historyWave = [];
  state.simulatedSeconds = 0;
  state.lastSnapshot = -1;
  state.accumulator = 0;
  state.lastFrame = 0;
  state.race.greenwave.events.unshift({
    time: 0,
    message: `Route locked: ${(state.route.distance / 1000).toFixed(1)} km, ${state.route.junctions.length} indicative junctions. Identical seed loaded in both worlds.`
  });
  mapPair.update(state.race);
  render();
  updateBenchmark();
  setStatus(state.mode === "commander" ? "Commander mode ready. Click a signal on the left map to request green." : "Corridor ready. Launch the race to compare both signal policies.");
  setButtonsForRoute(true);
  $("launchRace").disabled = false;
  $("repeatBenchmark").disabled = true;
}

function startRace() {
  if (!state.route) {
    loadRoute();
    return;
  }
  if (!state.race || state.race.fixed.completed && state.race.greenwave.completed) resetRace();
  state.running = true;
  state.paused = false;
  state.lastFrame = 0;
  $("pauseRace").textContent = "Ⅱ Pause";
  $("pauseRace").disabled = false;
  $("launchRace").disabled = true;
  setStatus("Race live. Both worlds are advancing from identical traffic and signal conditions.");
  state.rafId = requestAnimationFrame(frame);
}

function togglePause() {
  if (!state.running) return;
  state.paused = !state.paused;
  $("pauseRace").textContent = state.paused ? "▶ Resume" : "Ⅱ Pause";
  setStatus(state.paused ? "Race paused. The two worlds remain synchronized." : "Race live. Both worlds are advancing together.");
  if (!state.paused && !state.rafId) {
    state.lastFrame = 0;
    state.rafId = requestAnimationFrame(frame);
  }
}

function stopRace() {
  state.running = false;
  state.paused = false;
  if (state.rafId) cancelAnimationFrame(state.rafId);
  state.rafId = 0;
  $("pauseRace").textContent = "Ⅱ Pause";
}

function frame(timestamp) {
  if (!state.running || state.paused || !state.race) {
    state.rafId = 0;
    return;
  }
  if (!state.lastFrame) state.lastFrame = timestamp;
  const elapsed = Math.min((timestamp - state.lastFrame) / 1000, 0.1) * state.speed;
  state.lastFrame = timestamp;
  state.accumulator += elapsed;

  while (state.accumulator >= 0.1) {
    stepRace(state.race, 0.1, state.mode === "commander");
    state.simulatedSeconds += 0.1;
    state.accumulator -= 0.1;
    if (state.simulatedSeconds - state.lastSnapshot >= 1) {
      state.historyFixed.push(snapshot(state.race.fixed));
      state.historyWave.push(snapshot(state.race.greenwave));
      state.lastSnapshot = state.simulatedSeconds;
      trimHistory(state.historyFixed);
      trimHistory(state.historyWave);
    }
    if (state.race.fixed.completed && state.race.greenwave.completed) break;
  }

  if (timestamp - state.lastRender >= 40) {
    render();
    state.lastRender = timestamp;
  }
  if (state.race.fixed.completed && state.race.greenwave.completed) {
    finishRace();
    return;
  }
  state.rafId = requestAnimationFrame(frame);
}

function trimHistory(history) {
  if (history.length > 360) history.splice(0, history.length - 360);
}

function finishRace() {
  state.running = false;
  state.rafId = 0;
  render();
  updateBenchmark();
  $("pauseRace").disabled = true;
  $("launchRace").disabled = false;
  $("repeatBenchmark").disabled = false;
  const saved = getWorldMetrics(state.race.fixed).time - getWorldMetrics(state.race.greenwave).time;
  setStatus(saved >= 0
    ? `Race complete. GreenWave arrived ${formatClock(saved)} sooner in this simulation.`
    : `Race complete. Fixed timers arrived ${formatClock(Math.abs(saved))} sooner in this simulation.`);
}

function render() {
  if (!state.race) return;
  const fixed = getWorldMetrics(state.race.fixed);
  const wave = getWorldMetrics(state.race.greenwave);
  const saved = fixed.time - wave.time;
  $("fixedClock").textContent = formatClock(fixed.time);
  $("greenClock").textContent = formatClock(wave.time);
  $("fixedStops").textContent = String(fixed.stops);
  $("greenStops").textContent = String(wave.stops);
  $("fixedWait").textContent = formatClock(fixed.standingTime);
  $("greenWait").textContent = formatClock(wave.standingTime);
  $("savedTime").textContent = `${saved >= 0 ? "+" : "−"}${formatClock(Math.abs(saved))}`;
  $("raceVerdict").textContent = !state.race.fixed.completed && !state.race.greenwave.completed
    ? "SECONDS SAVED FOR THE PATIENT"
    : saved >= 0 ? "GREENWAVE ARRIVAL ADVANTAGE" : "FIXED-TIMER ARRIVAL ADVANTAGE";
  const crossDelta = wave.averageCrossWait - fixed.averageCrossWait;
  $("crossImpact").textContent = `Cross-street wait: ${crossDelta >= 0 ? "+" : "−"}${Math.abs(crossDelta).toFixed(1)} s per simulated vehicle`;
  $("fairnessValue").textContent = `${crossDelta >= 0 ? "+" : "−"}${Math.abs(crossDelta).toFixed(1)} s`;
  $("fairnessBar").style.width = `${Math.min(100, Math.abs(crossDelta) * 8)}%`;
  $("fairnessLabel").textContent = crossDelta > 0 ? "additional average wait vs fixed timers" : "average wait vs fixed timers";
  mapPair.update(state.race);
  renderFeed();
  drawSirenCamera($("cameraFixed"), state.route, state.race.fixed);
  drawSirenCamera($("cameraWave"), state.route, state.race.greenwave);
  drawTimeline($("timelineFixed"), state.historyFixed, state.route);
  drawTimeline($("timelineWave"), state.historyWave, state.route);
  updateBenchmark();
}

function renderFeed() {
  const feed = $("eventFeed");
  const events = state.race?.greenwave.events || [];
  if (!events.length) {
    feed.innerHTML = '<li class="empty-event">Signal decisions will appear when the race starts.</li>';
    return;
  }
  feed.replaceChildren(...events.slice(0, 12).map(event => {
    const item = document.createElement("li");
    const time = document.createElement("time");
    time.textContent = formatClock(event.time);
    const message = document.createElement("span");
    message.textContent = event.message;
    item.append(time, message);
    return item;
  }));
}

function updateBenchmark() {
  if (!state.race) return;
  const fixed = getWorldMetrics(state.race.fixed);
  const wave = getWorldMetrics(state.race.greenwave);
  const timeDelta = fixed.time - wave.time;
  const stopDelta = fixed.stops - wave.stops;
  const waitDelta = fixed.standingTime - wave.standingTime;
  const crossDelta = fixed.averageCrossWait - wave.averageCrossWait;
  $("tableFixedTime").textContent = fixed.completed ? formatClock(fixed.time) : "In progress";
  $("tableWaveTime").textContent = wave.completed ? formatClock(wave.time) : "In progress";
  $("tableTimeDelta").textContent = fixed.completed && wave.completed ? `${timeDelta >= 0 ? "+" : "−"}${formatClock(Math.abs(timeDelta))}` : "—";
  $("tableFixedStops").textContent = String(fixed.stops);
  $("tableWaveStops").textContent = String(wave.stops);
  $("tableStopDelta").textContent = `${stopDelta >= 0 ? "+" : "−"}${Math.abs(stopDelta)}`;
  $("tableFixedWait").textContent = formatClock(fixed.standingTime);
  $("tableWaveWait").textContent = formatClock(wave.standingTime);
  $("tableWaitDelta").textContent = `${waitDelta >= 0 ? "+" : "−"}${formatClock(Math.abs(waitDelta))}`;
  $("tableFixedCross").textContent = `${fixed.averageCrossWait.toFixed(1)} s`;
  $("tableWaveCross").textContent = `${wave.averageCrossWait.toFixed(1)} s`;
  $("tableCrossDelta").textContent = `${crossDelta >= 0 ? "+" : "−"}${Math.abs(crossDelta).toFixed(1)} s`;
  $("benchmarkNote").textContent = fixed.completed && wave.completed
    ? "This is one seeded simulation run. Change traffic or generate a new seed to compare again."
    : "Results will appear after both simulated ambulances reach the hospital.";
}

function setButtonsForRoute(ready) {
  $("launchRace").disabled = !ready;
  $("pauseRace").disabled = true;
  $("resetRace").disabled = !ready;
  $("newTraffic").disabled = !ready;
  $("repeatBenchmark").disabled = !ready;
}

function updateModeLabels() {
  const commander = state.mode === "commander";
  document.querySelector(".fixed-world h3").textContent = commander ? "Your signal control" : "Fixed timers";
  document.querySelector(".fixed-tag").textContent = commander ? "MANUAL COMMANDER" : "BASELINE";
  document.querySelector(".race-overview .overview-side:first-child .side-label").innerHTML = commander
    ? '<i class="red-pip"></i> YOUR CONTROL'
    : '<i class="red-pip"></i> FIXED TIMERS';
  document.querySelector(".fixed-world .world-kicker").textContent = commander ? "CONTROL GROUP A · YOU" : "CONTROL GROUP A";
}

function setStatus(message, isError = false) {
  const status = $("routeStatus");
  status.textContent = message;
  status.parentElement.classList.toggle("error", isError);
}

function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, "0")}`;
}
