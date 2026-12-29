import { bearingAt, positionAt } from "./geometry.js";
import { getSignalStates } from "./simulation.js";

const TRAFFIC_COUNT = 16;
const TRAFFIC_SPEEDS = Array.from({ length: TRAFFIC_COUNT }, (_, index) => 4 + (index % 5) * 0.8);

export function drawSirenCamera(canvas, route, world) {
  const { context, width, height } = prepareCanvas(canvas);
  const projection = makeProjection(route, width, height);
  const projectedRoute = route.coordinates
    .filter((_, index) => index % Math.max(1, Math.ceil(route.coordinates.length / 500)) === 0)
    .map(projection.project);
  const signals = getSignalStates(world);

  drawBackground(context, width, height);
  drawRoute(context, projectedRoute, world.policy);
  drawJunctions(context, route, projection, signals);
  drawTraffic(context, route, world, projection);
  drawAmbulance(context, route, world, projection);
  drawEndpoint(context, projection.project(positionAt(route, 0)), "INCIDENT", "#ff7182", width, height);
  drawEndpoint(context, projection.project(positionAt(route, route.distance)), "HOSPITAL", "#45dfa9", width, height);
  drawHud(context, width, height, world, route.distance);
}

function makeProjection(route, width, height) {
  const referenceLatitude = route.coordinates.reduce((sum, point) => sum + point[1], 0) / route.coordinates.length;
  const latitudeScale = Math.cos(referenceLatitude * Math.PI / 180);
  const points = route.coordinates.map(([lon, lat]) => [lon * latitudeScale, lat]);
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const padding = { left: 22, right: 22, top: 24, bottom: 42 };
  const scale = Math.min(
    (width - padding.left - padding.right) / Math.max(0.00001, maxX - minX),
    (height - padding.top - padding.bottom) / Math.max(0.00001, maxY - minY)
  );
  const drawnWidth = (maxX - minX) * scale;
  const drawnHeight = (maxY - minY) * scale;
  const left = padding.left + (width - padding.left - padding.right - drawnWidth) / 2;
  const top = padding.top + (height - padding.top - padding.bottom - drawnHeight) / 2;

  return {
    project([lat, lon]) {
      return {
        x: left + (lon * latitudeScale - minX) * scale,
        y: top + (maxY - lat) * scale
      };
    }
  };
}

function drawBackground(context, width, height) {
  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#111f30");
  gradient.addColorStop(1, "#0b1725");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.strokeStyle = "#34445a33";
  context.lineWidth = 1;
  for (let x = 16; x < width; x += 24) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = 16; y < height; y += 24) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
}

function drawRoute(context, points, policy) {
  if (points.length < 2) return;
  const routeColor = policy === "greenwave" ? "#31d9a1" : "#fc7182";
  strokePath(context, points, 14, "#060d17");
  strokePath(context, points, 9, "#34465d");
  strokePath(context, points, 3, routeColor);
  context.save();
  context.setLineDash([5, 6]);
  strokePath(context, points, 1, "#eff7ff99");
  context.restore();
}

function drawJunctions(context, route, projection, signals) {
  route.junctions.forEach((junction, index) => {
    const point = projection.project(positionAt(route, junction.distance));
    const signal = signals[index];
    context.fillStyle = "#0b1522";
    context.beginPath();
    context.arc(point.x, point.y, 5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = signal?.green ? "#3ae2ac" : "#ff7182";
    context.beginPath();
    context.arc(point.x, point.y, 2.5, 0, Math.PI * 2);
    context.fill();
  });
}

function drawTraffic(context, route, world, projection) {
  for (let index = 0; index < TRAFFIC_COUNT; index += 1) {
    const phase = ((index + 0.5) / TRAFFIC_COUNT) * route.distance;
    const trackDistance = positiveModulo(phase + world.time * TRAFFIC_SPEEDS[index], route.distance * 2);
    const distance = trackDistance <= route.distance ? trackDistance : route.distance * 2 - trackDistance;
    const point = projection.project(positionAt(route, distance));
    const nextPoint = projection.project(positionAt(route, Math.min(route.distance, distance + 2)));
    drawCar(context, point, nextPoint, index % 4 === 0 ? "#e5b95f" : "#d4e0ed");
  }
}

function drawCar(context, point, nextPoint, color) {
  const angle = Math.atan2(nextPoint.y - point.y, nextPoint.x - point.x) + Math.PI / 2;
  context.save();
  context.translate(point.x, point.y);
  context.rotate(angle);
  context.shadowColor = "#000a";
  context.shadowBlur = 4;
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(-3, -5, 6, 10, 2);
  context.fill();
  context.shadowBlur = 0;
  context.fillStyle = "#344b61";
  context.fillRect(-2, -3, 4, 3);
  context.restore();
}

function drawAmbulance(context, route, world, projection) {
  const point = projection.project(positionAt(route, world.distance));
  const nextPoint = projection.project(positionAt(route, Math.min(route.distance, world.distance + 3)));
  const angle = Math.atan2(nextPoint.y - point.y, nextPoint.x - point.x) + Math.PI / 2;

  context.save();
  context.translate(point.x, point.y);
  context.rotate(angle);
  context.shadowColor = "#55efbd";
  context.shadowBlur = 13;
  context.fillStyle = "#f4f8ff";
  context.beginPath();
  context.roundRect(-6, -10, 12, 20, 4);
  context.fill();
  context.shadowBlur = 0;
  context.fillStyle = "#d94e64";
  context.fillRect(-1.5, -4, 3, 8);
  context.fillRect(-4, -1.5, 8, 3);
  context.fillStyle = "#ec596e";
  context.fillRect(-4, -9, 8, 2);
  context.restore();
}

function drawEndpoint(context, point, label, color, width, height) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(point.x, point.y, 4, 0, Math.PI * 2);
  context.fill();
  context.font = "600 7px 'DM Mono', monospace";
  context.textAlign = point.x > width - 58 ? "right" : "left";
  const x = point.x > width - 58 ? point.x - 7 : point.x + 7;
  const y = Math.max(12, Math.min(height - 35, point.y - 5));
  context.fillText(label, x, y);
}

function drawHud(context, width, height, world, routeDistance) {
  context.fillStyle = "#07111e";
  context.fillRect(0, height - 23, width, 23);
  context.fillStyle = "#dce8f8";
  context.font = "600 8px 'DM Mono', monospace";
  context.textAlign = "left";
  const progress = Math.round(world.distance / routeDistance * 100);
  context.fillText(`FULL ROUTE · ${progress}%`, 9, height - 9);
  context.textAlign = "right";
  context.fillStyle = world.policy === "greenwave" ? "#62e6b9" : "#ff9aa7";
  context.fillText(world.policy === "greenwave" ? "GREENWAVE" : "FIXED TIMERS", width - 9, height - 9);
}

function strokePath(context, points, width, color) {
  context.beginPath();
  points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.stroke();
}

function positiveModulo(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

function prepareCanvas(canvas) {
  const bounds = canvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(bounds.width * ratio));
  const height = Math.max(1, Math.round(bounds.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { context, width: bounds.width, height: bounds.height };
}
