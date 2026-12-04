import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';
import { angleDelta } from '../lib/geo';
import { font, useTheme } from '../theme';
import { Glass } from './ui';

/** Animate an angle along the shortest way round (350° → 10° turns +20°, not −340°). */
function useSmoothAngle(deg: number) {
  const [value] = useState(() => new Animated.Value(deg));
  const current = useRef(deg);
  const rotate = useMemo(() => value.interpolate({ inputRange: [-36000, 36000], outputRange: ['-36000deg', '36000deg'] }), [value]);
  useEffect(() => {
    const next = current.current + angleDelta(current.current, deg);
    current.current = next;
    Animated.timing(value, { toValue: next, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [deg, value]);
  return rotate;
}

type Props = {
  /** Phone heading, degrees from true north; null when there is no compass. */
  heading: number | null;
  /** True bearing to aim at; null while locating. */
  target: number | null;
  arrived: boolean;
  /** Bearing is unreliable (too close for GPS to resolve): fade the needle. */
  dimmed?: boolean;
  size?: number;
};

const CARDINALS = [
  { deg: 0, label: 'N' },
  { deg: 90, label: 'E' },
  { deg: 180, label: 'S' },
  { deg: 270, label: 'W' },
];

/**
 * Compass dial: the tick ring turns with the phone so N stays on north,
 * and a slim needle with a soft beam points at the next waypoint.
 */
export function Dial({ heading, target, arrived, dimmed, size = 290 }: Props) {
  const t = useTheme();
  const ring = useSmoothAngle(heading === null ? 0 : -heading);
  const needle = useSmoothAngle(target === null ? 0 : target - (heading ?? 0));

  const ticks = useMemo(() => {
    const out = [];
    for (let i = 0; i < 120; i++) {
      const deg = i * 3;
      if (deg % 90 === 0) continue; // cardinal letters sit there
      const major = deg % 30 === 0;
      out.push(
        <Line
          key={deg}
          x1={100}
          y1={10}
          x2={100}
          y2={major ? 19 : 15}
          stroke={major ? t.secondary : t.tertiary}
          strokeWidth={major ? 1.4 : 0.8}
          strokeLinecap="round"
          transform={`rotate(${deg} 100 100)`}
        />,
      );
    }
    return out;
  }, [t]);

  return (
    <View style={{ width: size, height: size }}>
      <Glass round={size / 2} style={StyleSheet.absoluteFill} />

      {/* Rotating compass ring */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: ring }] }]}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          {ticks}
          {CARDINALS.map((c) => (
            <G key={c.label} transform={`rotate(${c.deg} 100 100)`}>
              <SvgText x={100} y={24} fontSize={11} textAnchor="middle" fontFamily={font.semibold} fill={c.label === 'N' ? t.red : t.secondary}>
                {c.label}
              </SvgText>
            </G>
          ))}
          <Circle cx={100} cy={100} r={70} stroke={t.separator} strokeWidth={0.6} fill="none" />
        </Svg>
      </Animated.View>

      {/* Needle */}
      {!arrived && (
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: needle }], opacity: target === null ? 0 : dimmed ? 0.18 : 1 }]}>
          <Svg width={size} height={size} viewBox="0 0 200 200">
            <Defs>
              <RadialGradient id="beam" cx={100} cy={100} r={78} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={t.accent} stopOpacity={0.32} />
                <Stop offset="1" stopColor={t.accent} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            {/* ±16° beam */}
            <Path d="M100 100 L78.5 25 A78 78 0 0 1 121.5 25 Z" fill="url(#beam)" />
            <Path d="M100 38 L113 96 Q100 88 87 96 Z" fill={t.accent} />
            <Path d="M100 38 L100 92" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={1} />
            <Circle cx={100} cy={100} r={5} fill={t.dark ? '#2C2C2E' : '#FFFFFF'} stroke={t.accent} strokeWidth={2} />
          </Svg>
        </Animated.View>
      )}

      {arrived && (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Svg width={size * 0.42} height={size * 0.42} viewBox="0 0 100 100">
            <Circle cx={50} cy={50} r={46} fill={t.green} opacity={0.16} />
            <Circle cx={50} cy={50} r={34} fill={t.green} />
            <Path d="M35 51 L46 62 L66 40" stroke="#FFFFFF" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </View>
      )}

      {/* Fixed lubber mark: where the top of the phone points */}
      <Svg width={size} height={size} viewBox="0 0 200 200" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Path d="M96 2.5 L104 2.5 L100 8 Z" fill={t.label} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
