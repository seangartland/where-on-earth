export const EARTH_RADIUS_KM = 6371.0088;
const RAD = Math.PI / 180;

export function lonLatToVector([lng, lat]) {
  const p = lat * RAD;
  const l = lng * RAD;
  const c = Math.cos(p);
  return [c * Math.cos(l), Math.sin(p), c * Math.sin(l)];
}

export function vectorToLonLat([x, y, z]) {
  const n = Math.hypot(x, y, z) || 1;
  return [Math.atan2(z, x) / RAD, Math.asin(y / n) / RAD];
}

// Globe-local vectors use Three.js's texture orientation, which mirrors the
// longitude axis from the geometry convention used by draw target assets.
export function globeVectorToLonLat([x, y, z]) {
  const n = Math.hypot(x, y, z) || 1;
  return [Math.atan2(-z, x) / RAD, Math.asin(y / n) / RAD];
}

export function lonLatToGlobeVector([lng, lat]) {
  const [x, y, z] = lonLatToVector([lng, lat]);
  return [x, y, -z];
}

export function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

export function angularDistance(a, b) {
  return Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
}

export function sphericalRingArea(ring, radius = EARTH_RADIUS_KM) {
  if (!ring || ring.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lng1, lat1] = ring[i];
    const [lng2, lat2] = ring[(i + 1) % ring.length];
    let dl = (lng2 - lng1) * RAD;
    if (dl > Math.PI) dl -= Math.PI * 2;
    if (dl < -Math.PI) dl += Math.PI * 2;
    sum += dl * (2 + Math.sin(lat1 * RAD) + Math.sin(lat2 * RAD));
  }
  let area = Math.abs(sum) * radius * radius / 2;
  const sphere = 4 * Math.PI * radius * radius;
  if (area > sphere / 2) area = sphere - area;
  return area;
}

export function sphericalCentroid(ring) {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const point of ring) {
    const v = lonLatToVector(point);
    x += v[0]; y += v[1]; z += v[2];
  }
  const n = Math.hypot(x, y, z) || 1;
  return [x / n, y / n, z / n];
}

export function boundingCap(ring, center = sphericalCentroid(ring)) {
  let radiusRad = 0;
  for (const point of ring) radiusRad = Math.max(radiusRad, angularDistance(center, lonLatToVector(point)));
  return { center, radiusDeg: radiusRad / RAD };
}

export function combinedBoundingCap(a, b) {
  const aRadius = a.radiusDeg * RAD;
  const bRadius = b.radiusDeg * RAD;
  const separation = angularDistance(a.center, b.center);
  if (aRadius >= separation + bRadius) return { center: a.center, radiusDeg: a.radiusDeg };
  if (bRadius >= separation + aRadius) return { center: b.center, radiusDeg: b.radiusDeg };
  const radius = Math.min(Math.PI, (separation + aRadius + bRadius) / 2);
  const fromA = (radius - aRadius) / Math.max(separation, 1e-9);
  const sinSeparation = Math.sin(separation);
  const center = sinSeparation < 1e-9 ? a.center : [0, 1, 2].map((index) => (
    Math.sin((1 - fromA) * separation) / sinSeparation * a.center[index]
      + Math.sin(fromA * separation) / sinSeparation * b.center[index]
  ));
  const length = Math.hypot(...center) || 1;
  return { center: center.map((value) => value / length), radiusDeg: radius / RAD };
}

export function equivalentRadius(areaKm2) { return Math.sqrt(areaKm2 / Math.PI); }

export function polygonArea(points, radius = EARTH_RADIUS_KM) {
  const ring = points.map((point) => point.length === 3 ? vectorToLonLat(point) : point);
  return sphericalRingArea(ring, radius);
}
