import * as Location from 'expo-location';
import { Magnetometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { angleDelta, norm360 } from '../lib/geo';

export type CourseSample = { deg: number; at: number };
export type HeadingSource = 'fused' | 'compass' | 'gps' | 'none';

export type HeadingState = {
  /** Best heading estimate, degrees true, or null if unknown. */
  heading: number | null;
  /** Smoothed raw compass, for diagnostics. */
  compass: number | null;
  /** Learned compass correction (GPS course − compass), degrees. */
  offset: number;
  source: HeadingSource;
  /** Compass reports poor calibration (wave in a figure 8). */
  needsCalibration: boolean;
};

/** Compass low-pass: weight of each new sample (~10–30 Hz input). */
const COMPASS_ALPHA = 0.2;
/** How fast the correction follows GPS course (per GPS sample, ~1 Hz). */
const OFFSET_ALPHA = 0.25;
/** The correction stays "fresh" this long after the last walking sample… */
const OFFSET_FRESH_MS = 15_000;
/** …then fades out over this time constant, because it's location-specific. */
const OFFSET_DECAY_MS = 45_000;

/**
 * Heading = smoothed compass + a correction learned while walking from the
 * GPS course. The compass reacts instantly to turning the phone; the GPS
 * course is immune to magnetic interference from cars and steel, so the
 * correction cancels the compass's local error. Without a compass, the GPS
 * course is used directly.
 */
export function useHeading(enabled: boolean, course: CourseSample | null): HeadingState {
  const [state, setState] = useState<HeadingState>({ heading: null, compass: null, offset: 0, source: 'none', needsCalibration: false });

  const smoothed = useRef<number | null>(null);
  const offset = useRef(0);
  const offsetAt = useRef(0);

  const emit = (needsCalibration: boolean) => {
    const c = smoothed.current;
    if (c === null) return;
    const age = Date.now() - offsetAt.current;
    const w = offsetAt.current === 0 ? 0 : age < OFFSET_FRESH_MS ? 1 : Math.exp(-(age - OFFSET_FRESH_MS) / OFFSET_DECAY_MS);
    const applied = offset.current * w;
    setState({ heading: norm360(c + applied), compass: c, offset: applied, source: w > 0.5 ? 'fused' : 'compass', needsCalibration });
  };
  const emitRef = useRef(emit);
  useEffect(() => {
    emitRef.current = emit;
  });

  // Learn the correction from each GPS course sample.
  useEffect(() => {
    if (!course || smoothed.current === null) return;
    const err = angleDelta(smoothed.current, course.deg);
    offset.current = offsetAt.current === 0 ? err : offset.current + OFFSET_ALPHA * angleDelta(offset.current, err);
    offsetAt.current = course.at;
  }, [course]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let remove: (() => void) | null = null;

    const sample = (deg: number, needsCalibration: boolean) => {
      // Circular low-pass so 359° → 1° doesn't average to 180°.
      smoothed.current = smoothed.current === null ? deg : norm360(smoothed.current + COMPASS_ALPHA * angleDelta(smoothed.current, deg));
      emitRef.current(needsCalibration);
    };

    const startMagnetometer = async () => {
      if (cancelled || !(await Magnetometer.isAvailableAsync().catch(() => false))) return;
      Magnetometer.setUpdateInterval(50);
      // Phone held flat, top edge forward: field along +y means facing north.
      const sub = Magnetometer.addListener(({ x, y }) => sample(norm360((Math.atan2(-x, y) * 180) / Math.PI), false));
      remove = () => sub.remove();
    };

    Location.watchHeadingAsync(
      (h) => {
        const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        // accuracy is a calibration level on both platforms: 0 = none … 3 = high.
        if (Number.isFinite(deg)) sample(deg, h.accuracy <= 1);
      },
      () => startMagnetometer(),
    )
      .then((sub) => {
        if (cancelled) sub.remove();
        else remove = () => sub.remove();
      })
      .catch(() => startMagnetometer());

    return () => {
      cancelled = true;
      remove?.();
    };
  }, [enabled]);

  // No compass at all (e.g. browser): fall back to the GPS course.
  if (state.compass === null && course) return { ...state, heading: course.deg, source: 'gps' };
  return state;
}
