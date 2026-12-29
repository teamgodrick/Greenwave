const SIGNAL_CYCLE = 62;
const BASE_GREEN = 34;
const STARTUP_CLEARANCE = 4;
const VEHICLE_HEADWAY = 1.35;
const STOP_LINE_METERS = 24;
const CROSSING_METERS = 22;
const RECOVERY_SECONDS = 12;

const TRAFFIC = {
  light: { arrivalRate: 0.012, initialQueue: 2 },
  normal: { arrivalRate: 0.024, initialQueue: 5 },
  rush: { arrivalRate: 0.043, initialQueue: 9 }
};

export function createRace(route, { traffic = "rush", weather = "clear", seed = 41, commanderMode = false } = {}) {
  const profile = makeTrafficProfile(route.junctions, traffic, seed);
  const speed = 11.1 * (weather === "monsoon" ? 0.72 : 1);
  const fixed = makeWorld("fixed", profile, speed);
  if (commanderMode) fixed.policy = "commander";
  return {
    route,
    traffic,
    speed,
    seed,
    fixed,
    greenwave: makeWorld("greenwave", profile, speed)
  };
}

function makeTrafficProfile(junctions, presetName, seed) {
  const preset = TRAFFIC[presetName] || TRAFFIC.rush;
  const random = randomFrom(seed);
  return junctions.map((junction, index) => ({
    id: junction.id,
    distance: junction.distance,
    label: junction.label,
    phaseOffset: random() * SIGNAL_CYCLE,
    queue: Math.floor(random() * (preset.initialQueue + 1)),
    crossQueue: Math.floor(random() * (preset.initialQueue * 1.4 + 2)),
    arrivalRate: preset.arrivalRate * (0.75 + random() * 0.5),
    nextArrivalAt: 1 + index * 0.17
  }));
}

function makeWorld(policy, profile, speed) {
  return {
    policy,
    speed,
    time: 0,
    distance: 0,
    ambulanceTime: 0,
    standingTime: 0,
    stops: 0,
    crossWaitSum: 0,
    crossVehicles: profile.reduce((sum, item) => sum + item.crossQueue, 0),
    junctions: profile.map(signal => ({ ...signal, serviceCarry: 0, crossServiceCarry: 0, stopped: false, requested: false, cleared: false, recoveryUntil: 0, manualUntil: 0 })),
    random: randomFrom(9031),
    completed: false,
    events: []
  };
}

export function stepRace(race, seconds, commanderMode = false) {
  stepWorld(race, race.fixed, seconds, false);
  stepWorld(race, race.greenwave, seconds, true);
  if (commanderMode && race.fixed.policy !== "commander") race.fixed.policy = "commander";
}

function stepWorld(race, world, seconds, predictive) {
  if (world.completed) return;
  world.time += seconds;
  const incomingRate = TRAFFIC[race.traffic]?.arrivalRate || TRAFFIC.rush.arrivalRate;

  for (const signal of world.junctions) {
    updateQueues(world, signal, seconds, incomingRate);
    if (predictive) requestPreemption(world, signal);
    else signal.requested = false;
  }

  const next = world.junctions.find(signal => !signal.cleared);
  const atStopLine = next && world.distance >= next.distance - STOP_LINE_METERS;
  const routeGreen = next ? signalIsGreen(world, next, predictive) : true;
  const queueClear = !next || next.queue <= 0;

  if (atStopLine && (!routeGreen || !queueClear)) {
    if (next && !next.stopped) {
      next.stopped = true;
      world.stops += 1;
      pushEvent(world, `${next.label}: ambulance waiting for a safe crossing.`);
    }
    world.standingTime += seconds;
  } else {
    if (atStopLine && next?.stopped) {
      next.stopped = false;
      pushEvent(world, `${next.label}: approach cleared; ambulance moving.`);
    }
    world.distance = Math.min(race.route.distance, world.distance + world.speed * seconds);
  }

  world.ambulanceTime += seconds;
  for (const signal of world.junctions) {
    if (world.distance >= signal.distance + CROSSING_METERS && !signal.cleared) {
      signal.cleared = true;
      if (predictive && signal.requested) {
        signal.recoveryUntil = world.time + RECOVERY_SECONDS;
        pushEvent(world, `${signal.label}: cleared. Cross-traffic recovery phase started.`);
      }
    }
  }

  if (world.distance >= race.route.distance) {
    world.completed = true;
    pushEvent(world, "Ambulance reached the receiving hospital.");
  }
}

function updateQueues(world, signal, seconds, arrivalRate) {
  if (world.random() < arrivalRate * seconds) {
    signal.queue += 1;
  }
  if (world.random() < arrivalRate * 1.3 * seconds) {
    signal.crossQueue += 1;
    world.crossVehicles += 1;
  }

  const green = signalIsGreen(world, signal, world.policy === "greenwave" || world.policy === "commander");
  if (green && signal.queue > 0) {
    signal.serviceCarry += seconds;
    while (signal.serviceCarry >= VEHICLE_HEADWAY && signal.queue > 0) {
      signal.queue -= 1;
      signal.serviceCarry -= VEHICLE_HEADWAY;
    }
  } else {
    signal.serviceCarry = 0;
  }

  if (green && signal.crossQueue > 0) {
    world.crossWaitSum += signal.crossQueue * seconds;
  } else if (signal.crossQueue > 0) {
    signal.crossServiceCarry += seconds;
    while (signal.crossServiceCarry >= VEHICLE_HEADWAY * 1.2 && signal.crossQueue > 0) {
      signal.crossQueue -= 1;
      signal.crossServiceCarry -= VEHICLE_HEADWAY * 1.2;
    }
  }
}

function requestPreemption(world, signal) {
  const eta = (signal.distance - world.distance) / world.speed;
  const queueClearance = signal.queue * VEHICLE_HEADWAY + STARTUP_CLEARANCE;
  const shouldRequest = eta >= -3 && eta <= queueClearance;
  if (shouldRequest && !signal.requested) {
    signal.requested = true;
    pushEvent(world, `${signal.label}: ${signal.queue} queued, ETA ${formatSeconds(Math.max(0, eta))}. Pre-flushing approach.`);
  }
  if (!shouldRequest && eta < -3) signal.requested = false;
}

function signalIsGreen(world, signal, predictive) {
  if (world.policy === "commander" && signal.manualUntil > world.time) return true;
  if (predictive && signal.requested) return true;
  if (world.time < signal.recoveryUntil) return false;
  return ((world.time + signal.phaseOffset) % SIGNAL_CYCLE) < BASE_GREEN;
}

export function requestManualGreen(world, junctionId) {
  const signal = world.junctions.find(item => item.id === junctionId);
  if (!signal) return false;
  signal.manualUntil = world.time + 14;
  pushEvent(world, `Manual commander: ${signal.label} requested green for 14s.`);
  return true;
}

export function getWorldMetrics(world) {
  return {
    time: world.ambulanceTime,
    standingTime: world.standingTime,
    stops: world.stops,
    distance: world.distance,
    completed: world.completed,
    averageCrossWait: world.crossWaitSum / Math.max(world.crossVehicles, 1)
  };
}

export function getSignalStates(world, predictive = world.policy === "greenwave") {
  return world.junctions.map(signal => ({
    id: signal.id,
    label: signal.label,
    distance: signal.distance,
    green: signalIsGreen(world, signal, predictive),
    requested: predictive && signal.requested,
    queue: signal.queue,
    cleared: signal.cleared
  }));
}

function pushEvent(world, message) {
  world.events.unshift({ time: world.time, message });
  if (world.events.length > 40) world.events.length = 40;
}

function formatSeconds(seconds) {
  return `${Math.round(seconds)}s`;
}

function randomFrom(seed) {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = state * 16807 % 2147483647;
    return (state - 1) / 2147483646;
  };
}
