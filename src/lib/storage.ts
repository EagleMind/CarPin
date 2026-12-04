import AsyncStorage from '@react-native-async-storage/async-storage';

export type ParkingSpot = {
  latitude: number;
  longitude: number;
  /** GPS horizontal accuracy in metres at the time of saving, if known. */
  accuracy: number | null;
  /** Epoch milliseconds. */
  savedAt: number;
};

export type Units = 'metric' | 'imperial';

const SPOT_KEY = 'parkhere/spot/v1';
const UNITS_KEY = 'parkhere/units/v1';

export async function saveSpot(spot: ParkingSpot): Promise<void> {
  await AsyncStorage.setItem(SPOT_KEY, JSON.stringify(spot));
}

export async function loadSpot(): Promise<ParkingSpot | null> {
  const raw = await AsyncStorage.getItem(SPOT_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as ParkingSpot;
    return Number.isFinite(s.latitude) && Number.isFinite(s.longitude) ? s : null;
  } catch {
    return null;
  }
}

export async function clearSpot(): Promise<void> {
  await AsyncStorage.removeItem(SPOT_KEY);
}

function defaultUnits(): Units {
  try {
    const locale = Intl.NumberFormat().resolvedOptions().locale ?? '';
    return /[-_](US|LR|MM)\b/i.test(locale) ? 'imperial' : 'metric';
  } catch {
    return 'metric';
  }
}

export async function loadUnits(): Promise<Units> {
  const v = await AsyncStorage.getItem(UNITS_KEY);
  return v === 'metric' || v === 'imperial' ? v : defaultUnits();
}

export async function saveUnits(units: Units): Promise<void> {
  await AsyncStorage.setItem(UNITS_KEY, units);
}
