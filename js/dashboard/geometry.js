export function prepareRoute(route) {
  const coordinates = route?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    throw new Error("The routing service returned no usable road geometry.");
  }

  const distances = [0];
  for (let index = 1; index < coordinates.length; index += 1) {
    distances.push(distances[index - 1] + haversine(coordinates[index - 1], coordinates[index]));
  }

  const distance = distances[distances.length - 1];
  const junctionCount = Math.max(3, Math.min(15, Math.round(distance / 650)));
  const junctions = Array.from({ length: junctionCount }, (_, index) => ({
    id: index + 1,
    distance: distance * ((index + 1) / (junctionCount + 1)),
    label: `Candidate junction ${String(index + 1).padStart(2, "0")}`
  }));

  return {
    coordinates,
    distances,
    distance,
    duration: Number(route.duration) || distance / 11.1,
    routeOptions: Number(route.routeOptions) || 1,
    provider: route.provider || "osrm",
    trafficAware: Boolean(route.trafficAware),
    closureAvoidanceGuaranteed: Boolean(route.closureAvoidanceGuaranteed),
    fallbackReason: route.fallbackReason || "",
    junctions
  };
}

export function positionAt(route, meters) {
  const distance = Math.max(0, Math.min(route.distance, meters));
  const segment = segmentAt(route, distance);
  const start = route.coordinates[segment];
  const end = route.coordinates[segment + 1];
  const segmentDistance = route.distances[segment + 1] - route.distances[segment];
  const fraction = segmentDistance ? (distance - route.distances[segment]) / segmentDistance : 0;
  return [
    start[1] + (end[1] - start[1]) * fraction,
    start[0] + (end[0] - start[0]) * fraction
  ];
}

export function bearingAt(route, meters) {
  const segment = segmentAt(route, Math.max(0, Math.min(route.distance, meters)));
  const start = route.coordinates[segment];
  const end = route.coordinates[segment + 1];
  return Math.atan2(end[1] - start[1], end[0] - start[0]) * 180 / Math.PI - 90;
}

export function segmentAt(route, distance) {
  let low = 0;
  let high = route.distances.length - 1;
  while (low < high - 1) {
    const middle = (low + high) >> 1;
    if (route.distances[middle] <= distance) low = middle;
    else high = middle;
  }
  return low;
}

function haversine([lon1, lat1], [lon2, lat2]) {
  const toRadians = value => value * Math.PI / 180;
  const latitudeDelta = toRadians(lat2 - lat1);
  const longitudeDelta = toRadians(lon2 - lon1);
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
