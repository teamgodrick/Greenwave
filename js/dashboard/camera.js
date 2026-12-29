import { bearingAt, positionAt } from "./geometry.js";
import { getSignalStates } from "./simulation.js";

const VEHICLE_COLORS = ["#d9e5f5", "#91acd0", "#e7b958", "#a9c5b2", "#d4d7de"];

export function drawSirenCamera(canvas, route, world) {
  const context = prepareCanvas(canvas);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const current = positionAt(route, world.distance);
  const bearing = bearingAt(route, world.distance) + 90;
  const radians = bearing * Math.PI / 180;
  const signals = getSignalStates(world);

  context.fillStyle = "#0a1422";
  context.fillRect(0, 0, width, height);
  drawRoad(context, route, world, current, radians, width, height);
  drawTraffic(context, route, world, current, radians, width, height);
  drawAmbulance(context, width / 2, height * 0.66);
  drawSignalGlow(context, route, world, current, radians, signals, width, height);
  drawHud(context, width, height, world);
}

function drawRoad(context, route, world, current, radians, width, height) {
  const start = Math.max(0, world.distance - 190);
  const end = Math.min(route.distance, world.distance + 220);
  const points = [];
  for (let distance = start; distance <= end; distance += 14) {
    points.push(project(positionAt(route, distance), current, radians, width, height));
  }
  if (points.length < 2) return;

  context.lineCap = "round";
  context.lineJoin = "round";
  strokePath(context, points, 82, "#28374d");
  strokePath(context, points, 62, "#17263b");
  strokePath(context, points, 2, "#7b899c");
  context.save();
  context.setLineDash([12, 12]);
  strokePath(context, points, 1, "#95a6bb88");
  context.restore();

  for (const signal of route.junctions) {
    if (Math.abs(signal.distance - world.distance) > 160) continue;
    const center = project(positionAt(route, signal.distance), current, radians, width, height);
    if (!isVisible(center, width, height, 55)) continue;
    context.strokeStyle = "#708098";
    context.lineWidth = 28;
    context.beginPath();
    context.moveTo(center.x - 42, center.y);
    context.lineTo(center.x + 42, center.y);
    context.stroke();
    context.fillStyle = "#51627a";
    context.fillRect(center.x - 1, center.y - 14, 2, 28);
  }
}

function drawTraffic(context, route, world, current, radians, width, height) {
  const start = Math.max(0, world.distance - 150);
  const end = Math.min(route.distance, world.distance + 205);
  const signals = world.junctions.filter(signal => signal.distance >= start && signal.distance <= end);

  for (let index = 0; index < 14; index += 1) {
    const distance = start + ((index * 47 + 23) % Math.max(1, end - start));
    const point = project(positionAt(route, distance), current, radians, width, height);
    if (!isVisible(point, width, height, 16)) continue;
    const lane = index % 2 ? -14 : 14;
    drawVehicle(context, point.x + lane, point.y, 13, 21, VEHICLE_COLORS[index % VEHICLE_COLORS.length]);
  }

  for (const signal of signals) {
    const point = project(positionAt(route, signal.distance), current, radians, width, height);
    if (!isVisible(point, width, height, 12)) continue;
    const count = Math.min(5, signal.queue);
    for (let index = 0; index < count; index += 1) {
      drawVehicle(context, point.x - 14, point.y + 21 + index * 17, 12, 17, VEHICLE_COLORS[(index + signal.id) % VEHICLE_COLORS.length]);
    }
  }
}

function drawSignalGlow(context, route, world, current, radians, signals, width, height) {
  route.junctions.forEach((junction, index) => {
    if (Math.abs(junction.distance - world.distance) > 170) return;
    const point = project(positionAt(route, junction.distance), current, radians, width, height);
    if (!isVisible(point, width, height, 14)) return;
    const signal = signals[index];
    context.beginPath();
    context.fillStyle = signal?.green ? "#30e3a8" : "#ff6475";
    context.shadowColor = context.fillStyle;
    context.shadowBlur = 12;
    context.arc(point.x + 48, point.y - 2, 4, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
  });
}

function drawAmbulance(context, x, y) {
  context.save();
  context.shadowColor = "#32e3a9";
  context.shadowBlur = 16;
  context.fillStyle = "#f4f8ff";
  roundRect(context, x - 13, y - 25, 26, 50, 7);
  context.shadowBlur = 0;
  context.fillStyle = "#e75268";
  context.fillRect(x - 3, y - 10, 6, 20);
  context.fillRect(x - 9, y - 3, 18, 6);
  context.fillStyle = "#213a52";
  roundRect(context, x - 8, y - 20, 16, 8, 3);
  context.fillStyle = "#f35165";
  context.fillRect(x - 6, y - 30, 12, 4);
  context.restore();
}

function drawHud(context, width, height, world) {
  const speed = Math.round(world.speed * 3.6);
  context.fillStyle = "#dce8f8";
  context.font = `600 ${Math.max(9, width * 0.028)}px "DM Mono", monospace`;
  context.textAlign = "left";
  context.fillText(`${world.policy === "greenwave" ? "GREENWAVE" : "BASELINE"} · ${speed} km/h`, 10, height - 11);
}

function drawVehicle(context, x, y, width, height, color) {
  context.save();
  context.fillStyle = color;
  roundRect(context, x - width / 2, y - height / 2, width, height, 3);
  context.fillStyle = "#2c4961";
  context.fillRect(x - width / 2 + 3, y - height / 2 + 4, width - 6, 5);
  context.restore();
}

function project([lat, lon], [centerLat, centerLon], radians, width, height) {
  const east = (lon - centerLon) * 111320 * Math.cos(centerLat * Math.PI / 180);
  const north = (centerLat - lat) * 110540;
  const forward = east * Math.sin(radians) + north * Math.cos(radians);
  const side = east * Math.cos(radians) - north * Math.sin(radians);
  const scale = Math.min(width / 310, height / 245);
  return { x: width / 2 + side * scale, y: height * 0.66 - forward * scale };
}

function isVisible(point, width, height, padding) {
  return point.x > -padding && point.x < width + padding && point.y > -padding && point.y < height + padding;
}

function strokePath(context, points, width, color) {
  context.beginPath();
  points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

function prepareCanvas(canvas) {
  const bounds = canvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.max(1, Math.round(bounds.width * ratio));
  const pixelHeight = Math.max(1, Math.round(bounds.height * ratio));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return context;
}

function roundRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  context.fill();
}
