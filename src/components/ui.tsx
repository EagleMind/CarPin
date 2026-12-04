import { BlurView } from 'expo-blur';
import { ReactNode, useId } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { font, radius, type, useTheme } from '../theme';

/** Soft, out-of-focus colour fields behind the glass, like a macOS wallpaper. */
export function Backdrop() {
  const t = useTheme();
  // Gradient ids must be unique: on web every mounted screen shares one DOM.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const blobs = [
    { cx: '12%', cy: '8%', r: '60%', c: t.aurora[0], o: t.dark ? 0.55 : 0.45 },
    { cx: '95%', cy: '38%', r: '55%', c: t.aurora[1], o: t.dark ? 0.45 : 0.35 },
    { cx: '30%', cy: '100%', r: '65%', c: t.aurora[2], o: t.dark ? 0.4 : 0.35 },
  ];
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: t.window }]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          {blobs.map((b, i) => (
            <RadialGradient key={i} id={`b${uid}${i}`} cx={b.cx} cy={b.cy} r={b.r} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={b.c} stopOpacity={b.o} />
              <Stop offset="1" stopColor={b.c} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {blobs.map((_, i) => (
          <Rect key={i} width="100%" height="100%" fill={`url(#b${uid}${i})`} />
        ))}
      </Svg>
    </View>
  );
}

/** Frosted material panel with a hairline edge. */
export function Glass({ children, style, round = radius.lg }: { children?: ReactNode; style?: StyleProp<ViewStyle>; round?: number }) {
  const t = useTheme();
  return (
    <View
      style={[
        { borderRadius: round, shadowColor: '#000', shadowOpacity: t.dark ? 0.35 : 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
        style,
      ]}
    >
      <View style={[StyleSheet.absoluteFill, { borderRadius: round, overflow: 'hidden' }]}>
        {Platform.OS === 'ios' ? (
          <BlurView tint={t.dark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'} intensity={80} style={StyleSheet.absoluteFill} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: t.glass }]} />
        )}
      </View>
      <View style={[StyleSheet.absoluteFill, { borderRadius: round, borderWidth: StyleSheet.hairlineWidth, borderColor: t.glassEdge }]} pointerEvents="none" />
      {children}
    </View>
  );
}

type ButtonProps = { label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'destructive'; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> };

export function Button({ label, onPress, kind = 'secondary', busy, disabled, style }: ButtonProps) {
  const t = useTheme();
  const primary = kind === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: t.accent, shadowColor: t.accent, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }
          : { backgroundColor: t.control, borderWidth: StyleSheet.hairlineWidth, borderColor: t.dark ? t.glassEdge : t.hairline, shadowColor: '#000', shadowOpacity: t.dark ? 0 : 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
        pressed && { opacity: 0.75 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={primary ? t.onAccent : t.secondary} />
      ) : (
        <Text style={[type.headline, { color: primary ? t.onAccent : kind === 'destructive' ? t.red : t.label }]}>{label}</Text>
      )}
    </Pressable>
  );
}

/** macOS segmented control. */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={[styles.segTrack, { backgroundColor: t.controlTrack }]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.seg, on && { backgroundColor: t.dark ? 'rgba(255,255,255,0.22)' : '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 }]}
          >
            <Text style={[type.footnote, { color: t.label, fontFamily: on ? font.semibold : font.medium }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Inset grouped list row, as in System Settings. */
export function Row({ label, value, mono, last }: { label: string; value: string; mono?: boolean; last?: boolean }) {
  const t = useTheme();
  return (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.separator }]}>
      <Text style={[type.body, { color: t.label }]}>{label}</Text>
      <Text
        style={[type.body, { color: t.secondary, fontVariant: ['tabular-nums'] }, mono && { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 13 }]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

/** Small capsule status label with a coloured dot. */
export function Chip({ text, color }: { text: string; color: string }) {
  const t = useTheme();
  return (
    <Glass round={999} style={styles.chip}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[type.footnote, { color: t.secondary, flexShrink: 1 }]}>{text}</Text>
    </Glass>
  );
}

const styles = StyleSheet.create({
  button: { height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  segTrack: { flexDirection: 'row', borderRadius: 9, padding: 2 },
  seg: { minWidth: 40, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, marginLeft: 16, paddingRight: 16, gap: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 6, maxWidth: '100%' },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
