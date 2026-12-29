import { getSignalStates } from "./simulation.js";

export function snapshot(world) {
  return {
    time: world.time,
    distance: world.distance,
    signals: getSignalStates(world).map(signal => signal.green)
  };
}

export function drawTimeline(canvas, history, route) {
  const { context, width, height } = prepareCanvas(canvas);
  const left = 39;
  const top = 14;
  const right = 10;
  const bottom = 23;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const rowHeight = plotHeight / Math.max(route.junctions.length, 1);
  const latest = history[history.length - 1];
  const windowEnd = Math.max(90, latest?.time || 0);
  const windowStart = Math.max(0, windowEnd - 300);
  const timeRange = Math.max(90, windowEnd - windowStart);

  context.fillStyle = "#0b1524";
  context.fillRect(0, 0, width, height);
  drawGrid(context, left, top, plotWidth, plotHeight, windowStart, timeRange);
  drawSignalBands(context, history, route, left, top, plotWidth, rowHeight, windowStart, timeRange);
  drawAmbulancePath(context, history, route, left, top, plotWidth, plotHeight, windowStart, timeRange);
  drawAxisLabels(context, route, left, top, plotWidth, plotHeight, windowStart, timeRange);
}

function drawGrid(context, left, top, width, height, start, range) {
  context.strokeStyle = "#263650";
  context.lineWidth = 1;
  context.font = "8px 'DM Mono', monospace";
  context.fillStyle = "#8394ae";
  context.textAlign = "center";
  for (let second = Math.ceil(start / 60) * 60; second <= start + range; second += 60) {
    const x = left + ((second - start) / range) * width;
    context.beginPath();
    context.moveTo(x, top);
    context.lineTo(x, top + height);
    context.stroke();
    context.fillText(`${Math.floor(second / 60)}m`, x, top + height + 14);
  }
}

function drawSignalBands(context, history, route, left, top, width, rowHeight, start, range) {
  route.junctions.forEach((junction, index) => {
    const y = top + index * rowHeight;
    context.fillStyle = "#14233a";
    context.fillRect(left, y + 2, width, Math.max(3, rowHeight - 4));
    context.fillStyle = "#95a7c0";
    context.font = "8px 'DM Mono', monospace";
    context.textAlign = "right";
    context.fillText(String(junction.id).padStart(2, "0"), left - 7, y + rowHeight * 0.68);

    for (let sample = 1; sample < history.length; sample += 1) {
      const current = history[sample];
      const previous = history[sample - 1];
      if (current.time < start || previous.time > start + range) continue;
      const x1 = left + (Math.max(previous.time, start) - start) / range * width;
      const x2 = left + (Math.min(current.time, start + range) - start) / range * width;
      context.fillStyle = current.signals[index] ? "#20bd8d" : "#c94d66";
      context.fillRect(x1, y + 3, Math.max(1, x2 - x1), Math.max(2, rowHeight - 6));
    }
  });
}

function drawAmbulancePath(context, history, route, left, top, width, height, start, range) {
  if (history.length < 2) return;
  context.beginPath();
  history.forEach((sample, index) => {
    const x = left + (sample.time - start) / range * width;
    const y = top + height - (sample.distance / route.distance) * height;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.strokeStyle = "#f4d276";
  context.lineWidth = 2;
  context.shadowColor = "#f4d27688";
  context.shadowBlur = 5;
  context.stroke();
  context.shadowBlur = 0;
}

function drawAxisLabels(context, route, left, top, width, height) {
  context.fillStyle = "#8293ad";
  context.font = "8px 'DM Mono', monospace";
  context.textAlign = "left";
  context.fillText("HOSPITAL", left, top - 3);
  context.fillText("CRASH SITE", left, top + height + 14);
  context.textAlign = "right";
  context.fillText(`${(route.distance / 1000).toFixed(1)} km`, width + left, top - 3);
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
