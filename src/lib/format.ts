import type { Maneuver, Turn } from './routing';
import type { Units } from './storage';

const FT_PER_M = 3.28084;

/** Human distance, rounded more coarsely the further away it is. */
export function formatDistance(m: number, units: Units): string {
  if (units === 'imperial') {
    const ft = m * FT_PER_M;
    if (ft < 1000) return `${Math.max(0, Math.round(ft / (ft < 100 ? 5 : 10)) * (ft < 100 ? 5 : 10))} ft`;
    return `${(ft / 5280).toFixed(1)} mi`;
  }
  if (m < 1000) return `${Math.max(0, Math.round(m / (m < 50 ? 1 : 5)) * (m < 50 ? 1 : 5))} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

const TURN_TEXT: Record<Turn, string> = {
  depart: 'Head out',
  straight: 'Continue straight',
  'slight-left': 'Bear left',
  left: 'Turn left',
  'sharp-left': 'Turn sharp left',
  'slight-right': 'Bear right',
  right: 'Turn right',
  'sharp-right': 'Turn sharp right',
  uturn: 'Turn around',
  roundabout: 'Go around the roundabout',
  arrive: 'Your car is ahead',
};

/** Within this distance of a turn, the turn becomes the headline cue. */
export const TURN_ANNOUNCE_M = 40;

export type CueIcon = Turn | 'nearby' | 'offline';
export type Cue = { title: string; subtitle: string; icon: CueIcon };

export function cueFor(m: Maneuver, distToManeuver: number, units: Units): Cue {
  const d = formatDistance(distToManeuver, units);
  const onto = m.name ? ` onto ${m.name}` : '';

  if (m.turn === 'arrive') {
    return distToManeuver <= TURN_ANNOUNCE_M
      ? { title: `Your car is ${d} ahead`, subtitle: 'Look around — you are almost there', icon: 'arrive' }
      : { title: 'Continue straight', subtitle: `Your car is ${d} ahead`, icon: 'straight' };
  }
  if (distToManeuver <= 6) return { title: `${TURN_TEXT[m.turn]} now`, subtitle: onto.trim(), icon: m.turn };
  if (distToManeuver <= TURN_ANNOUNCE_M) return { title: `${TURN_TEXT[m.turn]} in ${d}`, subtitle: onto.trim(), icon: m.turn };
  return { title: 'Continue straight', subtitle: `then ${TURN_TEXT[m.turn].toLowerCase()} in ${d}${onto}`, icon: 'straight' };
}

export function formatTime(ms: number): string {
  const d = new Date(ms);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

export function formatAgo(ms: number, now = Date.now()): string {
  const min = Math.round((now - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${min % 60} min ago`;
  const days = Math.floor(h / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
