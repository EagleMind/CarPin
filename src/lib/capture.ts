import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { combineFixes, RawFix } from './filter';

export type Precision = 'precise' | 'approximate';

/** iOS "Precise Location" off, or Android "Approximate" chosen: positions are km-scale. */
export function precisionOf(perm: Location.LocationPermissionResponse): Precision {
  if (perm.ios?.accuracy === 'reduced') return 'approximate';
  if (perm.android?.accuracy === 'coarse') return 'approximate';
  return 'precise';
}

/**
 * Ask Android to switch on high-accuracy mode (GPS + Wi-Fi + cell) if it's off.
 * Shows the system dialog; harmless if already on or on other platforms.
 */
export async function ensureHighAccuracyMode(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Location.enableNetworkProviderAsync();
  } catch {
    // User declined: carry on with GPS only.
  }
}

export function toRawFix(l: Location.LocationObject): RawFix {
  return {
    latitude: l.coords.latitude,
    longitude: l.coords.longitude,
    accuracy: l.coords.accuracy ?? null,
    timestamp: l.timestamp,
    speed: l.coords.speed,
    course: l.coords.heading,
  };
}

export type CaptureProgress = { accuracy: number | null; fixes: number };

/**
 * Stand-still capture: collect fixes for a few seconds and average them,
 * weighted by accuracy. Finishes early once enough good fixes are in.
 */
export async function captureSpot(
  onProgress?: (p: CaptureProgress) => void,
  { maxMs = 10_000, minMs = 3_000, goodM = 10, goodCount = 6 } = {},
): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  const started = Date.now();
  const fixes: RawFix[] = [];

  const result = await new Promise<ReturnType<typeof combineFixes>>((resolve) => {
    let sub: Location.LocationSubscription | null = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sub?.remove();
      resolve(combineFixes(fixes));
    };
    const timer = setTimeout(finish, maxMs);

    Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 500, distanceInterval: 0 }, (l) => {
      // Skip cached positions and coarse network fixes.
      if (Date.now() - l.timestamp > 5000) return;
      if (l.coords.accuracy == null || l.coords.accuracy > 50) return;
      fixes.push(toRawFix(l));
      const combined = combineFixes(fixes);
      onProgress?.({ accuracy: combined?.accuracy ?? null, fixes: fixes.length });
      const good = fixes.filter((f) => f.accuracy! <= goodM).length;
      if (Date.now() - started >= minMs && good >= goodCount) finish();
    })
      .then((s) => (done ? s.remove() : (sub = s)))
      .catch(finish);
  });

  if (result) return result;
  // Nothing usable in time: fall back to a single best-effort fix.
  const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
  return { latitude: l.coords.latitude, longitude: l.coords.longitude, accuracy: l.coords.accuracy ?? 50 };
}
