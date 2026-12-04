import { haversine, lerp, LatLng, projectOnSegment } from './geo';

export type Turn =
  | 'depart'
  | 'straight'
  | 'slight-left'
  | 'left'
  | 'sharp-left'
  | 'slight-right'
  | 'right'
  | 'sharp-right'
  | 'uturn'
  | 'roundabout'
  | 'arrive';

export type Maneuver = {
  turn: Turn;
  /** Street / path name after the maneuver, if any. */
  name: string;
  location: LatLng;
  /** Distance from the start of the route polyline to this maneuver, metres. */
  along: number;
};

export type RouteSource = 'osrm' | 'direct';

export type Route = {
  coords: LatLng[];
  /** cum[i] = distance along the polyline from coords[0] to coords[i]. */
  cum: number[];
  total: number;
  maneuvers: Maneuver[];
  source: RouteSource;
};

export type RouteProgress = {
  /** Distance along the polyline of the user's snapped position. */
  along: number;
  /** Segment index the user was snapped to. */
  segment: number;
  /** Distance from the user to the route line, metres. */
  offRoute: number;
  /** Route distance left to the car, metres. */
  remaining: number;
};

const OSRM_URL = process.env.EXPO_PUBLIC_OSRM_URL ?? 'https://routing.openstreetmap.de/routed-foot';
const FETCH_TIMEOUT_MS = 8000;

// ---------------------------------------------------------------------------
// Building routes

function buildRoute(rawCoords: LatLng[], rawManeuvers: Omit<Maneuver, 'along'>[], source: RouteSource, from: LatLng, to: LatLng): Route {
  // The router snaps both ends to the path network. Re-attach the real
  // start (user) and end (car) so the last metres through a parking lot
  // are still guided.
  const coords = [...rawCoords];
  if (coords.length === 0 || haversine(from, coords[0]) > 2) coords.unshift(from);
  if (haversine(to, coords[coords.length - 1]) > 2) coords.push(to);

  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  const total = cum[cum.length - 1];

  // Place each maneuver on the polyline, searching forward so loops don't confuse it.
  let hint = 0;
  const maneuvers: Maneuver[] = rawManeuvers
    .filter((m) => m.turn !== 'depart' && m.turn !== 'arrive')
    .map((m) => {
      const p = projectAlong(coords, cum, m.location, hint, coords.length - 1);
      hint = p.segment;
      return { ...m, along: p.along };
    });
  maneuvers.push({ turn: 'arrive', name: '', location: to, along: total });

  return { coords, cum, total, maneuvers, source };
}

export function directRoute(from: LatLng, to: LatLng): Route {
  return buildRoute([from, to], [], 'direct', from, to);
}

async function fetchJson(url: string, init?: RequestInit): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`Routing HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function osrmTurn(type: string, modifier?: string): Turn {
  if (type === 'depart') return 'depart';
  if (type === 'arrive') return 'arrive';
  if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') return 'roundabout';
  switch (modifier) {
    case 'uturn': return 'uturn';
    case 'sharp left': return 'sharp-left';
    case 'left': return 'left';
    case 'slight left': return 'slight-left';
    case 'sharp right': return 'sharp-right';
    case 'right': return 'right';
    case 'slight right': return 'slight-right';
    default: return 'straight';
  }
}

async function fetchOsrm(from: LatLng, to: LatLng, opts: RouteOptions): Promise<Route> {
  const pts = `${from.longitude},${from.latitude};${to.longitude},${to.latitude}`;
  // Walking direction helps OSRM snap the start to the path you're actually on,
  // not a parallel one across a fence.
  const bearings = opts.bearing != null ? `&bearings=${Math.round(opts.bearing) % 360},60;` : '';
  const json = await fetchJson(`${OSRM_URL}/route/v1/foot/${pts}?overview=full&geometries=geojson&steps=true${bearings}`);
  const route = json?.routes?.[0];
  if (json?.code !== 'Ok' || !route) throw new Error(json?.message ?? 'No route');

  const coords: LatLng[] = route.geometry.coordinates.map(([lon, lat]: number[]) => ({ latitude: lat, longitude: lon }));
  const maneuvers = route.legs
    .flatMap((leg: any) => leg.steps)
    .filter((s: any) => !(s.maneuver.type === 'continue' && s.maneuver.modifier === 'straight') && s.maneuver.type !== 'new name')
    .map((s: any) => ({
      turn: osrmTurn(s.maneuver.type, s.maneuver.modifier),
      name: s.name ?? '',
      location: { latitude: s.maneuver.location[1], longitude: s.maneuver.location[0] },
    }))
    .filter((m: { turn: Turn }) => m.turn !== 'straight');
  return buildRoute(coords, maneuvers, 'osrm', from, to);
}

export type RouteOptions = {
  /** User's direction of travel, degrees true, if walking. */
  bearing?: number | null;
};

/** Fetch a walking route; throws if the routing service is unreachable. */
export async function fetchWalkingRoute(from: LatLng, to: LatLng, opts: RouteOptions = {}): Promise<Route> {
  try {
    return await fetchOsrm(from, to, opts);
  } catch (e) {
    // A bearing constraint can leave no matching segment; retry without it.
    if (opts.bearing != null) return fetchOsrm(from, to, {});
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Following a route

function projectAlong(coords: LatLng[], cum: number[], p: LatLng, from: number, to: number) {
  let best = { along: 0, segment: 0, dist: Infinity };
  for (let i = Math.max(0, from); i < Math.min(to, coords.length - 1); i++) {
    const { t, dist } = projectOnSegment(p, coords[i], coords[i + 1]);
    if (dist < best.dist) best = { along: cum[i] + t * (cum[i + 1] - cum[i]), segment: i, dist };
  }
  if (best.dist === Infinity) best = { along: 0, segment: 0, dist: haversine(p, coords[0]) };
  return best;
}

/**
 * Snap the user onto the route. Segments behind the previous position get a
 * small penalty so GPS jitter near a hairpin doesn't jump progress backwards.
 */
export function routeProgress(route: Route, p: LatLng, prevAlong: number): RouteProgress {
  let best = { along: 0, segment: 0, dist: Infinity, score: Infinity };
  for (let i = 0; i < route.coords.length - 1; i++) {
    const { t, dist } = projectOnSegment(p, route.coords[i], route.coords[i + 1]);
    const along = route.cum[i] + t * (route.cum[i + 1] - route.cum[i]);
    const score = dist + (along < prevAlong - 15 ? 12 : 0);
    if (score < best.score) best = { along, segment: i, dist, score };
  }
  return { along: best.along, segment: best.segment, offRoute: best.dist, remaining: Math.max(0, route.total - best.along) };
}

/** The point `along` metres from the start of the route. */
export function pointAt(route: Route, along: number): LatLng {
  const { coords, cum } = route;
  if (along <= 0) return coords[0];
  if (along >= route.total) return coords[coords.length - 1];
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < along) i++;
  const span = cum[i + 1] - cum[i];
  return lerp(coords[i], coords[i + 1], span === 0 ? 0 : (along - cum[i]) / span);
}

/** First maneuver still ahead of the user. */
export function nextManeuver(route: Route, along: number): Maneuver {
  return route.maneuvers.find((m) => m.along > along + 3) ?? route.maneuvers[route.maneuvers.length - 1];
}
