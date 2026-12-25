// The brain: traffic, routing and signals. No drawing here.

// Same seed gives the same random numbers, so both maps get identical traffic.
function random(sim) {
  sim.seed = (sim.seed * 16807) % 2147483647;
  return sim.seed / 2147483647;
}

function axisOf(side) { return (side === "N" || side === "S") ? "NS" : "EW"; }
function otherAxis(axis) { return axis === "NS" ? "EW" : "NS"; }

// Which side of junction b do we enter from, when coming from junction a?
function sideFrom(a, b) {
  if (b === a + 1) return "W";
  if (b === a - 1) return "E";
  if (b === a + COLS) return "N";
  return "S";
}

function neighbours(i) {
  var list = [];
  if (i % COLS > 0) list.push(i - 1);
  if (i % COLS < COLS - 1) list.push(i + 1);
  if (i >= COLS) list.push(i - COLS);
  if (i + COLS < COLS * ROWS) list.push(i + COLS);
  return list;
}

// Dijkstra: the cheapest route, where cost = driving time + time to clear the queue.
function findRoute(sim) {
  var cost = [], before = [], done = [], i, n;
  for (i = 0; i < COLS * ROWS; i++) cost.push(Infinity);
  cost[START] = 0;
  while (true) {
    var best = -1;
    for (i = 0; i < COLS * ROWS; i++)
      if (!done[i] && (best === -1 || cost[i] < cost[best])) best = i;
    if (best === -1 || best === HOSPITAL) break;
    done[best] = true;
    var list = neighbours(best);
    for (n = 0; n < list.length; n++) {
      var next = list[n];
      var queue = sim.junctions[next].queue[sideFrom(best, next)];
      var total = cost[best] + BLOCK / sim.preset.speed + queue * sim.preset.gap;
      if (total < cost[next]) { cost[next] = total; before[next] = best; }
    }
  }
  var route = [HOSPITAL];
  while (route[0] !== START) route.unshift(before[route[0]]);
  return route;
}

function makeSim(presetName, seed, greenTime, mode) {
  var sim = { preset: PRESETS[presetName], mode: mode, greenTime: greenTime,
              junctions: [], time: 0, waitSum: 0, cars: 0, seed: seed };
  for (var i = 0; i < COLS * ROWS; i++) {
    var j = { queue: {}, out: {}, state: "green", timer: 0, hold: null, extra: 0 };
    j.phase = random(sim) < 0.5 ? "EW" : "NS";
    j.timer = random(sim) * greenTime;
    for (var s = 0; s < 4; s++) {
      j.queue[SIDES[s]] = Math.floor(random(sim) * (sim.preset.startCars + 1));
      j.out[SIDES[s]] = 0;
    }
    sim.junctions.push(j);
  }
  sim.route = findRoute(sim);
  sim.amb = { leg: 0, dist: 0, ahead: null, done: false, time: 0 };
  return sim;
}

// Start changing a signal. It always goes amber, then all-red, then green.
function switchSignal(j) {
  if (j.state === "green") { j.state = "amber"; j.timer = 0; }
}

function updateSignal(sim, j, dt) {
  j.timer += dt;
  if (j.state === "amber" && j.timer >= AMBER) { j.state = "red"; j.timer = 0; }
  else if (j.state === "red" && j.timer >= ALL_RED) {
    j.state = "green"; j.timer = 0; j.phase = otherAxis(j.phase);
  } else if (j.state === "green") {
    if (j.hold) { if (j.phase !== j.hold) switchSignal(j); }
    else if (sim.mode !== "commander" && j.timer >= sim.greenTime + j.extra) {
      j.extra = 0; switchSignal(j);
    }
  }
}

function updateTraffic(sim, index, dt) {
  var j = sim.junctions[index];
  var amb = sim.amb;
  var onRoute = sim.route.indexOf(index);
  for (var s = 0; s < 4; s++) {
    var side = SIDES[s];
    if (random(sim) < sim.preset.rate * dt) { j.queue[side]++; sim.cars++; }
    // count waiting on the side roads of the ambulance route
    if (onRoute > 0 && axisOf(side) !== axisOf(sideFrom(sim.route[onRoute - 1], index)))
      sim.waitSum += j.queue[side] * dt;
    var open = j.state === "green" && j.phase === axisOf(side) && j.timer > START_DELAY;
    if (!open || j.queue[side] === 0) { j.out[side] = 0; continue; }
    j.out[side] += dt;
    if (j.out[side] >= sim.preset.gap) {
      j.out[side] = 0;
      j.queue[side]--;
      var ambHere = !amb.done && sim.route[amb.leg + 1] === index &&
                    sideFrom(sim.route[amb.leg], index) === side;
      if (ambHere && amb.ahead > 0) amb.ahead--;
    }
  }
}

function updateAmbulance(sim, dt) {
  var amb = sim.amb;
  if (amb.done) return;
  amb.time += dt;
  var target = sim.route[amb.leg + 1];
  var side = sideFrom(sim.route[amb.leg], target);
  var j = sim.junctions[target];
  var queue = amb.ahead === null ? j.queue[side] : amb.ahead;
  var stopAt = BLOCK - 14 - Math.min(queue, 10) * 8;
  amb.dist = Math.min(amb.dist + sim.preset.speed * dt, Math.max(amb.dist, stopAt));
  if (amb.dist < stopAt) return;
  if (amb.ahead === null) amb.ahead = j.queue[side];   // join the queue
  if (amb.ahead === 0 && j.state === "green" && j.phase === axisOf(side)) {
    if (sim.mode === "greenwave") {     // recovery: side road gets extra time
      j.hold = null;
      j.extra = EXTRA_GREEN;
      switchSignal(j);
    }
    amb.leg++;
    amb.dist = 0;
    amb.ahead = null;
    if (amb.leg === sim.route.length - 1) amb.done = true;
  }
}

// GreenWave: turn green when the arrival time is close to the time the queue needs.
function greenWave(sim) {
  var amb = sim.amb;
  for (var k = amb.leg + 1; k < sim.route.length && !amb.done; k++) {
    var j = sim.junctions[sim.route[k]];
    var side = sideFrom(sim.route[k - 1], sim.route[k]);
    var eta = ((k - amb.leg) * BLOCK - amb.dist) / sim.preset.speed;
    var lead = AMBER + ALL_RED + START_DELAY + j.queue[side] * sim.preset.gap + SAFETY;
    if (eta <= lead) j.hold = axisOf(side);
  }
}

function step(sim, dt) {
  sim.time += dt;
  if (sim.mode === "greenwave") greenWave(sim);
  for (var i = 0; i < sim.junctions.length; i++) {
    updateSignal(sim, sim.junctions[i], dt);
    updateTraffic(sim, i, dt);
  }
  updateAmbulance(sim, dt);
}
