import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { ensureHighAccuracyMode, Precision, precisionOf, toRawFix } from '../lib/capture';
import { PositionFilter } from '../lib/filter';
import { cueFor, Cue } from '../lib/format';
import { bearing, haversine, LatLng } from '../lib/geo';
import { directRoute, fetchWalkingRoute, nextManeuver, pointAt, Route, RouteSource, routeProgress } from '../lib/routing';
import type { ParkingSpot, Units } from '../lib/storage';
import type { CourseSample } from './useHeading';

/** Arrival radius floor (metres); grows with combined uncertainty up to ARRIVE_MAX_M. */
const ARRIVE_M = 6;
const ARRIVE_MAX_M = 12;
/** Leave the arrived state again past this distance (hysteresis). */
const UNARRIVE_M = 25;
/** Arrival is only trusted when the filtered position is at least this good. */
const ARRIVE_MAX_SIGMA_M = 15;
/** Within this distance, skip the route and point straight at the car… */
const FINAL_ENTER_M = 40;
/** …until the user is this far away again. */
const FINAL_EXIT_M = 55;
/** Ignore cached fixes older than this. */
const STALE_FIX_MS = 15000;
/** The arrow points at the spot this far ahead along the path. */
const LOOKAHEAD_M = 12;
/** Minimum gap between route requests. */
const REROUTE_COOLDOWN_MS = 8000;
/** While on a straight-line fallback, retry the router this often. */
const DIRECT_RETRY_MS = 30000;
/** Walking speed above which the course over ground is trusted. */
const COURSE_MIN_SPEED = 0.8;

export type GuidanceStatus = 'permission-denied' | 'locating' | 'routing' | 'guiding' | 'arrived';

export type Guidance = {
  status: GuidanceStatus;
  /** True bearing from the user to the point the arrow should aim at. */
  targetBearing: number | null;
  /** Walking distance left (route), or straight-line distance near the car / offline. */
  remaining: number | null;
  straightLine: number | null;
  cue: Cue | null;
  /** Raw accuracy the phone reports for the latest fix, metres. */
  gpsAccuracy: number | null;
  /** 1σ error of the user→car distance: filtered position and saved spot combined. */
  uncertainty: number | null;
  /** False when the car is inside the uncertainty: the bearing is noise. */
  bearingReliable: boolean;
  source: RouteSource | null;
  rerouting: boolean;
  /** Close to the car: guiding straight at it, not along the route. */
  nearby: boolean;
  /** Direction of travel while walking steadily (from the OS, or from the track). */
  course: CourseSample | null;
  /** The OS only gave approximate location (Precise Location off). */
  precision: Precision;
  /** Re-request permission (after the user changed settings). */
  retry: () => void;
};

type GuidanceState = Omit<Guidance, 'retry'>;

const initial: GuidanceState = {
  status: 'locating',
  targetBearing: null,
  remaining: null,
  straightLine: null,
  cue: null,
  gpsAccuracy: null,
  uncertainty: null,
  bearingReliable: true,
  source: null,
  rerouting: false,
  nearby: false,
  course: null,
  precision: 'precise',
};

function buzz(kind: 'turn' | 'arrive') {
  if (Platform.OS === 'web') return;
  if (kind === 'arrive') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
}

type TrackPoint = LatLng & { t: number };

/** Course from the filtered track: bearing over the last ≥6 m, if covered briskly. */
function trackCourse(track: TrackPoint[]): number | null {
  const now = track[track.length - 1];
  for (let i = track.length - 2; i >= 0; i--) {
    const d = haversine(track[i], now);
    if (d >= 6) {
      const dt = (now.t - track[i].t) / 1000;
      return dt > 0 && dt <= 10 && d / dt >= COURSE_MIN_SPEED ? bearing(track[i], now) : null;
    }
  }
  return null;
}

export function useGuidance(spot: ParkingSpot | null, units: Units): Guidance {
  const [state, setState] = useState<GuidanceState>(initial);
  const [attempt, setAttempt] = useState(0);

  const route = useRef<Route | null>(null);
  const along = useRef(0);
  const offCount = useRef(0);
  const lastFetch = useRef(0);
  const fetching = useRef(false);
  const arrived = useRef(false);
  const nearCount = useRef(0);
  const finalApproach = useRef(false);
  const announced = useRef<number | null>(null);
  const lastFix = useRef<Location.LocationObject | null>(null);
  const filter = useRef(new PositionFilter());
  const track = useRef<TrackPoint[]>([]);
  const courseRef = useRef<number | null>(null);
  const unitsRef = useRef(units);
  useEffect(() => {
    unitsRef.current = units;
  }, [units]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!spot) return;
    const car: LatLng = { latitude: spot.latitude, longitude: spot.longitude };
    const spotSigma = spot.accuracy ?? 10;
    let cancelled = false;
    let sub: Location.LocationSubscription | null = null;

    route.current = null;
    along.current = 0;
    arrived.current = false;
    nearCount.current = 0;
    finalApproach.current = false;
    announced.current = null;
    lastFix.current = null;
    filter.current.reset();
    track.current = [];
    courseRef.current = null;

    const requestRoute = async (from: LatLng) => {
      if (fetching.current) return;
      fetching.current = true;
      lastFetch.current = Date.now();
      const isReroute = route.current !== null;
      setState((s) => ({ ...s, rerouting: isReroute, status: isReroute ? s.status : 'routing' }));
      let next: Route;
      try {
        next = await fetchWalkingRoute(from, car, { bearing: courseRef.current });
      } catch {
        // Offline or router down: guide in a straight line and retry later.
        next = route.current?.source === 'direct' ? route.current : directRoute(from, car);
      }
      fetching.current = false;
      if (cancelled) return;
      route.current = next;
      along.current = 0;
      offCount.current = 0;
      announced.current = null;
      setState((s) => ({ ...s, rerouting: false }));
      if (lastFix.current) process(lastFix.current);
    };

    const process = (fix: Location.LocationObject) => {
      // The first callback can be a cached position from minutes ago.
      if (Date.now() - fix.timestamp > STALE_FIX_MS) return;
      lastFix.current = fix;
      const acc = fix.coords.accuracy ?? null;

      // Smooth the position and drop multipath jumps.
      const est = filter.current.update(toRawFix(fix));
      if (!est.accepted) {
        setState((s) => ({ ...s, gpsAccuracy: acc }));
        return;
      }
      const user: LatLng = { latitude: est.latitude, longitude: est.longitude };
      const sigma = est.sigma;
      const uncertainty = Math.sqrt(sigma * sigma + spotSigma * spotSigma);
      const straight = haversine(user, car);
      const bearingReliable = straight > Math.max(ARRIVE_M, 1.5 * uncertainty);

      // Direction of travel: the OS course when it has one, else from our own track.
      track.current.push({ ...user, t: fix.timestamp });
      if (track.current.length > 20) track.current.shift();
      const { heading: osCourse, speed } = fix.coords;
      const course =
        sigma > 12 ? null : osCourse != null && osCourse >= 0 && speed != null && speed >= COURSE_MIN_SPEED ? osCourse : trackCourse(track.current);
      courseRef.current = course;
      const courseSample = course === null ? null : { deg: course, at: fix.timestamp };

      const base = { gpsAccuracy: acc, uncertainty, bearingReliable, straightLine: straight, course: courseSample };

      // Arrival: two consecutive confident fixes inside a radius that respects
      // both position errors; sticky (hysteresis) so jitter can't flip it.
      const arriveR = Math.min(ARRIVE_MAX_M, Math.max(ARRIVE_M, uncertainty));
      nearCount.current = straight <= arriveR && sigma <= ARRIVE_MAX_SIGMA_M ? nearCount.current + 1 : 0;
      if (arrived.current ? straight < UNARRIVE_M : nearCount.current >= 2) {
        if (!arrived.current) buzz('arrive');
        arrived.current = true;
        setState((s) => ({ ...s, ...base, status: 'arrived', targetBearing: bearing(user, car), remaining: straight, cue: { title: 'You have arrived', subtitle: 'Your car should be right here', icon: 'arrive' } }));
        return;
      }
      arrived.current = false;

      // Close to the car the router's snapping makes the route a detour
      // (you → nearest path → back to the car), so point straight at it.
      finalApproach.current = straight <= (finalApproach.current ? FINAL_EXIT_M : FINAL_ENTER_M);
      if (finalApproach.current) {
        setState((s) => ({
          ...s,
          ...base,
          status: 'guiding',
          targetBearing: bearing(user, car),
          remaining: straight,
          nearby: true,
          cue: bearingReliable
            ? { title: 'Your car is ahead', subtitle: 'Follow the arrow', icon: 'nearby' }
            : { title: 'Your car is right around you', subtitle: 'GPS can’t resolve the last few metres — look around', icon: 'nearby' },
        }));
        return;
      }

      const r = route.current;
      if (!r) {
        requestRoute(user);
        setState((s) => ({ ...s, ...base, status: 'routing' }));
        return;
      }

      if (r.source === 'direct') {
        if (Date.now() - lastFetch.current > DIRECT_RETRY_MS) requestRoute(user);
        setState((s) => ({
          ...s,
          ...base,
          status: 'guiding',
          nearby: false,
          source: 'direct',
          targetBearing: bearing(user, car),
          remaining: straight,
          cue: { title: 'Head toward the arrow', subtitle: 'No walking route available — showing straight-line direction', icon: 'offline' },
        }));
        return;
      }

      const prog = routeProgress(r, user, along.current);
      along.current = prog.along;

      // Off-route: two consecutive fixes clearly off the path, scaled by the filter's uncertainty.
      const threshold = Math.min(60, Math.max(20, 2.5 * sigma, acc ?? 0));
      offCount.current = prog.offRoute > threshold ? offCount.current + 1 : 0;
      if (offCount.current >= 2 && Date.now() - lastFetch.current > REROUTE_COOLDOWN_MS) requestRoute(user);

      const target = prog.remaining <= LOOKAHEAD_M ? car : pointAt(r, prog.along + LOOKAHEAD_M);
      const m = nextManeuver(r, prog.along);
      const toTurn = Math.max(0, m.along - prog.along);
      if (m.turn !== 'arrive' && toTurn <= 15 && announced.current !== m.along) {
        announced.current = m.along;
        buzz('turn');
      }

      setState((s) => ({
        ...s,
        ...base,
        status: 'guiding',
        nearby: false,
        source: r.source,
        targetBearing: bearing(user, target),
        remaining: prog.remaining + Math.min(prog.offRoute, 50),
        cue: offCount.current > 0 ? { title: 'Return to the path', subtitle: 'Follow the arrow back to your route', icon: 'uturn' } : cueFor(m, toTurn, unitsRef.current),
      }));
    };

    (async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (!perm.granted) {
        setState((s) => ({ ...s, status: 'permission-denied' }));
        return;
      }
      setState({ ...initial, precision: precisionOf(perm) });
      await ensureHighAccuracyMode();
      if (cancelled) return;
      const s = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, process);
      if (cancelled) s.remove();
      else sub = s;
    })();

    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [spot, attempt]);

  return { ...state, retry };
}
