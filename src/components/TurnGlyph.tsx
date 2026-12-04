import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { CueIcon } from '../lib/format';
import { useTheme } from '../theme';

const PATHS: Record<CueIcon, string> = {
  depart: 'M12 20V5M6.5 10.5 12 5l5.5 5.5',
  straight: 'M12 20V5M6.5 10.5 12 5l5.5 5.5',
  left: 'M16 20v-8a4 4 0 0 0-4-4H5M9 4 5 8l4 4',
  right: 'M8 20v-8a4 4 0 0 1 4-4h7M15 4l4 4-4 4',
  'slight-left': 'M15 20v-7L8 6M8 12V6h6',
  'slight-right': 'M9 20v-7l7-7M10 6h6v6',
  'sharp-left': 'M16 20V6L6 16M6 10v6h6',
  'sharp-right': 'M8 20V6l10 10M18 10v6h-6',
  uturn: 'M8 20V9a4 4 0 0 1 8 0v7M12.5 12.5 16 16l3.5-3.5',
  roundabout: 'M12 20v-6M15 7l4-4M15.5 3H19v3.5',
  arrive: 'M12 21s-6-5.5-6-10.5a6 6 0 0 1 12 0C18 15.5 12 21 12 21Z',
  nearby: 'M12 2v3M12 19v3M2 12h3M19 12h3',
  offline: 'M12 3l3 9-3 9-3-9z',
};

/** Rounded-square badge with a line glyph for the current cue. */
export function TurnGlyph({ icon, size = 44 }: { icon: CueIcon; size?: number }) {
  const t = useTheme();
  const bg = icon === 'arrive' ? t.green : icon === 'offline' || icon === 'uturn' ? t.orange : t.accent;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.27, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <Path d={PATHS[icon]} />
        {icon === 'roundabout' && <Circle cx={12} cy={10} r={4} />}
        {icon === 'arrive' && <Circle cx={12} cy={10.5} r={2.2} />}
        {icon === 'nearby' && (
          <>
            <Circle cx={12} cy={12} r={7} />
            <Circle cx={12} cy={12} r={2} fill="#FFFFFF" />
          </>
        )}
      </Svg>
    </View>
  );
}
