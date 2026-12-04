import { haversine, LatLng } from './geo';

const M_PER_DEG_LAT = 111_320;

export type RawFix = LatLng & {
  /** Reported horizontal accuracy (1σ-ish radius), metres. */
  accuracy: number | null;
  timestamp: number;
  /** m/s, from the OS, if known. */
  speed?: number | null;
  /** Course over ground, degrees true, if known. */
  course?: number | null;
};

export type Estimate = LatLng & {
  /** Estimated 1σ error of the filtered position, metres. */
  sigma: number;
  /** False when this fix was rejected as an outlier (estimate unchanged). */
  accepted: boolean;
};

/**
 * Kalman filter for walking position (position state, velocity fed from the
 * OS course/speed for prediction). Each fix is weighted by its reported
 * accuracy, so a ±4 m fix pulls hard and a ±40 m one barely moves the
 * estimate. Jumps far outside the combined uncertainty are rejected, unless
 * they persist (then the filter re-locks on them).
 */
export class PositionFilter {
  private lat = 0;
  private lon = 0;
  private variance = -1; // m²; negative = uninitialised
  private t = 0;
  private vNorth = 0; // m/s
  private vEast = 0;
  private rejects = 0;

  /** @param processNoise how fast uncertainty grows between fixes, m/s (walking). */
  constructor(private processNoise = 2.5) {}

  get initialised() {
    return this.variance >= 0;
  }

  reset() {
    this.variance = -1;
    this.rejects = 0;
  }

  update(f: RawFix): Estimate {
    const acc = Math.max(3, f.accuracy ?? 30);
    const r = acc * acc;

    if (this.variance < 0) return this.lock(f, r);

    // Predict: move by the last known velocity, and grow uncertainty with time.
    const dt = Math.max(0, (f.timestamp - this.t) / 1000);
    if (dt > 0) {
      const mPerDegLon = M_PER_DEG_LAT * Math.cos((this.lat * Math.PI) / 180);
      this.lat += (this.vNorth * dt) / M_PER_DEG_LAT;
      this.lon += (this.vEast * dt) / mPerDegLon;
      this.variance += dt * this.processNoise * this.processNoise;
      this.t = f.timestamp;
    }

    // Gate: reject fixes implausibly far from the prediction (multipath jumps).
    const d = haversine({ latitude: this.lat, longitude: this.lon }, f);
    if (d > 3 * Math.sqrt(this.variance + r) + 5) {
      if (++this.rejects < 3) return { latitude: this.lat, longitude: this.lon, sigma: Math.sqrt(this.variance), accepted: false };
      return this.lock(f, r); // three in a row: we were the ones who were wrong
    }
    this.rejects = 0;

    // Update.
    const k = this.variance / (this.variance + r);
    this.lat += k * (f.latitude - this.lat);
    this.lon += k * (f.longitude - this.lon);
    this.variance *= 1 - k;
    this.setVelocity(f);
    return { latitude: this.lat, longitude: this.lon, sigma: Math.sqrt(this.variance), accepted: true };
  }

  private lock(f: RawFix, r: number): Estimate {
    this.lat = f.latitude;
    this.lon = f.longitude;
    this.variance = r;
    this.t = f.timestamp;
    this.rejects = 0;
    this.setVelocity(f);
    return { latitude: this.lat, longitude: this.lon, sigma: Math.sqrt(r), accepted: true };
  }

  private setVelocity(f: RawFix) {
    if (f.speed != null && f.speed >= 0.5 && f.course != null && f.course >= 0) {
      const c = (f.course * Math.PI) / 180;
      this.vNorth = f.speed * Math.cos(c);
      this.vEast = f.speed * Math.sin(c);
    } else {
      this.vNorth = 0;
      this.vEast = 0;
    }
  }
}

/**
 * Combine several fixes taken while standing still: inverse-variance
 * weighted mean, ignoring fixes much worse than the best one.
 * GPS errors are correlated over seconds, so the reported accuracy is
 * floored at 60 % of the best single fix rather than shrinking by √n.
 */
export function combineFixes(fixes: RawFix[]): { latitude: number; longitude: number; accuracy: number } | null {
  const usable = fixes.filter((f) => f.accuracy != null && f.accuracy > 0);
  if (!usable.length) return null;
  const best = Math.min(...usable.map((f) => f.accuracy!));
  const keep = usable.filter((f) => f.accuracy! <= Math.max(best * 2, best + 4));
  let w = 0;
  let lat = 0;
  let lon = 0;
  for (const f of keep) {
    const wi = 1 / (f.accuracy! * f.accuracy!);
    w += wi;
    lat += wi * f.latitude;
    lon += wi * f.longitude;
  }
  return { latitude: lat / w, longitude: lon / w, accuracy: Math.max(1 / Math.sqrt(w), best * 0.6) };
}
