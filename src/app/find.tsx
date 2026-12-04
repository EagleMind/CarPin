import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Dial } from '../components/Dial';
import { TurnGlyph } from '../components/TurnGlyph';
import { Backdrop, Button, Chip, Glass, Segmented } from '../components/ui';
import { useGuidance } from '../hooks/useGuidance';
import { useHeading } from '../hooks/useHeading';
import { formatDistance } from '../lib/format';
import { clearSpot, loadSpot, loadUnits, ParkingSpot, saveUnits, Units } from '../lib/storage';
import { font, type, useTheme } from '../theme';

function Toolbar({ units, onUnits }: { units: Units; onUnits: (u: Units) => void }) {
  const t = useTheme();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={styles.toolbar}>
      <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
        <Svg width={11} height={18} viewBox="0 0 11 18">
          <Path d="M9 2 2 9l7 7" stroke={t.accent} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
        <Text style={[type.body, { color: t.accent }]}>Back</Text>
      </Pressable>
      <Text style={[type.headline, styles.toolbarTitle, { color: t.label }]} pointerEvents="none">
        Find My Car
      </Text>
      <Segmented
        value={units}
        onChange={onUnits}
        options={[
          { value: 'metric', label: 'km' },
          { value: 'imperial', label: 'mi' },
        ]}
      />
    </View>
  );
}

function Message({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[styles.center, { flex: 1 }]}>
      <Glass style={styles.message}>
        <Text style={[type.title, { color: t.label, textAlign: 'center' }]}>{title}</Text>
        <Text style={[type.callout, { color: t.secondary, textAlign: 'center', marginTop: 6 }]}>{body}</Text>
        <View style={{ gap: 10, marginTop: 20, alignSelf: 'stretch' }}>{children}</View>
      </Glass>
    </View>
  );
}

export default function FindScreen() {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const t = useTheme();
  const [spot, setSpot] = useState<ParkingSpot | null | undefined>(undefined);
  const [units, setUnits] = useState<Units>('metric');

  useEffect(() => {
    Promise.all([loadSpot(), loadUnits()]).then(([s, u]) => {
      setSpot(s);
      setUnits(u);
    });
  }, []);

  const g = useGuidance(spot ?? null, units);
  const [debug, setDebug] = useState(false);
  const h = useHeading(!!spot && g.status !== 'permission-denied', g.course);

  const changeUnits = (u: Units) => {
    setUnits(u);
    saveUnits(u);
  };

  const heading = h.heading;
  const arrived = g.status === 'arrived';
  const loading = g.status === 'locating' || g.status === 'routing';
  // Inside the combined GPS uncertainty the bearing to the car is noise: dim the arrow.
  const uncertain = !arrived && !g.bearingReliable;
  const cue = g.cue;

  const chips: { text: string; color: string }[] = [];
  if (debug) {
    const f = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n)}°`);
    chips.push({
      text: `hdg ${f(heading)} ${h.source} · cmp ${f(h.compass)} ${h.offset >= 0 ? '+' : ''}${Math.round(h.offset)}° · gps ${f(g.course?.deg)} · brg ${f(g.targetBearing)} · fix ±${g.gpsAccuracy?.toFixed(0) ?? '—'}m · σ ${g.uncertainty?.toFixed(1) ?? '—'}m`,
      color: t.accent,
    });
  }
  if (g.precision === 'approximate') chips.push({ text: 'Precise Location off', color: t.red });
  if (g.rerouting) chips.push({ text: 'Recalculating', color: t.accent });
  if (g.source === 'direct' && !g.nearby) chips.push({ text: 'Offline · straight line', color: t.orange });
  if (heading === null && g.targetBearing !== null) chips.push({ text: 'No compass · north-up', color: t.orange });
  else if (h.needsCalibration && h.source === 'compass') chips.push({ text: 'Calibrate · move in a figure 8', color: t.orange });
  if (g.gpsAccuracy != null && g.gpsAccuracy > 30) chips.push({ text: `Weak GPS ±${formatDistance(g.gpsAccuracy, units)}`, color: t.orange });
  if (!chips.length && g.uncertainty != null && !loading) chips.push({ text: `Accurate to ±${formatDistance(g.uncertainty, units)}`, color: t.green });

  let body: React.ReactNode;
  if (spot === undefined) {
    body = (
      <View style={[styles.center, { flex: 1 }]}>
        <ActivityIndicator color={t.secondary} />
      </View>
    );
  } else if (spot === null) {
    body = (
      <Message title="No Spot Saved" body="Save your parking spot first, then come back here to find it.">
        <Button kind="primary" label="Go Back" onPress={() => router.replace('/')} />
      </Message>
    );
  } else if (g.status === 'permission-denied') {
    body = (
      <Message title="Location Needed" body="Parkhere needs your location to guide you back to your car.">
        <Button kind="primary" label="Open Settings" onPress={() => Linking.openSettings()} />
        <Button label="Try Again" onPress={g.retry} />
      </Message>
    );
  } else {
    body = (
      <>
        {/* Cue banner */}
        <Glass style={styles.banner}>
          {loading || !cue ? (
            <View style={[styles.glyphSlot, styles.center]}>
              <ActivityIndicator color={t.secondary} />
            </View>
          ) : (
            <TurnGlyph icon={cue.icon} />
          )}
          <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
            <Text style={[type.title, { color: arrived ? t.green : t.label }]} numberOfLines={2}>
              {loading ? (g.status === 'routing' ? 'Finding a walking route…' : 'Locating you…') : cue?.title}
            </Text>
            {!loading && !!cue?.subtitle && (
              <Text style={[type.callout, { color: t.secondary, marginTop: 2 }]} numberOfLines={2}>
                {cue.subtitle}
              </Text>
            )}
          </View>
        </Glass>

        <View style={[styles.center, { flex: 1 }]}>
          <Dial heading={heading} target={g.targetBearing} arrived={arrived} dimmed={uncertain} />
        </View>

        <View style={styles.center}>
          {/* Tap the distance to show heading diagnostics */}
          <Pressable onPress={() => setDebug((d) => !d)} accessibilityHint="Shows heading diagnostics" style={styles.center}>
            {g.remaining !== null && !arrived ? (
              <>
                <Text style={[styles.distance, { color: t.label }]}>{formatDistance(g.remaining, units)}</Text>
                <Text style={[type.caption, { color: t.secondary }]}>
                  {g.nearby ? 'to your car' : g.source === 'direct' ? 'straight-line distance' : 'walking distance'}
                  {h.source === 'fused' ? '  ·  gps-corrected' : h.source === 'gps' ? '  ·  gps heading' : ''}
                </Text>
              </>
            ) : (
              <View style={{ height: 82, width: 200 }} />
            )}
          </Pressable>
          <View style={styles.chips}>
            {chips.map((c) => (
              <Chip key={c.text} text={c.text} color={c.color} />
            ))}
          </View>
        </View>

        {arrived && (
          <View style={styles.footer}>
            <Button
              kind="primary"
              label="Found It — Clear Spot"
              onPress={async () => {
                await clearSpot();
                router.replace('/');
              }}
            />
            <Button label="Keep Spot Saved" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          </View>
        )}
      </>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <SafeAreaView style={styles.screen}>
        <Toolbar units={units} onUnits={changeUnits} />
        {body}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  center: { alignItems: 'center', justifyContent: 'center' },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, paddingBottom: 6, minHeight: 44 },
  toolbarTitle: { position: 'absolute', left: 0, right: 0, textAlign: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, marginTop: 10, minHeight: 84 },
  glyphSlot: { width: 44, height: 44 },
  distance: { fontFamily: font.extraLight, fontSize: 64, letterSpacing: -2, fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 14, marginBottom: 16, minHeight: 32 },
  message: { padding: 24, alignItems: 'center', alignSelf: 'stretch' },
  footer: { gap: 10, paddingTop: 16, paddingBottom: 12 },
});
