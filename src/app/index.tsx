import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Line } from 'react-native-svg';
import { Backdrop, Button, Glass, Row } from '../components/ui';
import { formatAgo, formatDistance, formatTime } from '../lib/format';
import { CaptureProgress, captureSpot, ensureHighAccuracyMode, precisionOf } from '../lib/capture';
import { clearSpot, loadSpot, loadUnits, ParkingSpot, saveSpot, Units } from '../lib/storage';
import { font, type, useTheme } from '../theme';

function formatCoords(s: ParkingSpot): string {
  const lat = `${Math.abs(s.latitude).toFixed(5)}° ${s.latitude >= 0 ? 'N' : 'S'}`;
  const lon = `${Math.abs(s.longitude).toFixed(5)}° ${s.longitude >= 0 ? 'E' : 'W'}`;
  return `${lat}  ${lon}`;
}

/** The big round "save" control: a tick ring that slowly turns while GPS settles. */
function SaveDial({ saving, onPress }: { saving: boolean; onPress: () => void }) {
  const t = useTheme();
  const [spin] = useState(() => new Animated.Value(0));
  const rotate = useMemo(() => spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }), [spin]);

  useEffect(() => {
    if (!saving) return;
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [saving, spin]);

  const ticks = useMemo(
    () =>
      Array.from({ length: 60 }, (_, i) => (
        <Line
          key={i}
          x1={100}
          y1={6}
          x2={100}
          y2={i % 5 === 0 ? 15 : 11}
          stroke={t.accent}
          strokeOpacity={i % 5 === 0 ? 0.7 : 0.3}
          strokeWidth={i % 5 === 0 ? 1.4 : 0.9}
          strokeLinecap="round"
          transform={`rotate(${i * 6} 100 100)`}
        />
      )),
    [t],
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Save parking spot"
      onPress={onPress}
      disabled={saving}
      style={({ pressed }) => [styles.dialWrap, pressed && { transform: [{ scale: 0.97 }] }]}
    >
      <Glass round={130} style={StyleSheet.absoluteFill} />
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
        <Svg width="100%" height="100%" viewBox="0 0 200 200">
          {ticks}
        </Svg>
      </Animated.View>
      <View style={[styles.dialCore, { backgroundColor: t.accent, shadowColor: t.accent }]}>
        {saving ? <ActivityIndicator color={t.onAccent} /> : <Text style={[styles.dialP, { color: t.onAccent }]}>P</Text>}
      </View>
    </Pressable>
  );
}

export default function HomeScreen() {
  const t = useTheme();
  const [spot, setSpot] = useState<ParkingSpot | null>(null);
  const [units, setUnits] = useState<Units>('metric');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<CaptureProgress | null>(null);

  useFocusEffect(
    useCallback(() => {
      Promise.all([loadSpot(), loadUnits()]).then(([s, u]) => {
        setSpot(s);
        setUnits(u);
        setLoaded(true);
      });
    }, []),
  );

  const onSave = async () => {
    setError(null);
    setSaving(true);
    setProgress(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setError(perm.canAskAgain ? 'Location permission is needed to save your spot.' : 'Location is turned off for Parkhere. Tap to open Settings.');
        return;
      }
      if (precisionOf(perm) === 'approximate') {
        setError('Precise Location is off, so Parkhere can only see your general area. Tap to turn it on in Settings.');
        return;
      }
      await ensureHighAccuracyMode();
      const fix = await captureSpot(setProgress);
      const next: ParkingSpot = { latitude: fix.latitude, longitude: fix.longitude, accuracy: fix.accuracy, savedAt: Date.now() };
      await saveSpot(next);
      setSpot(next);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setError('Could not get your location. Make sure GPS is on and try again.');
    } finally {
      setSaving(false);
    }
  };

  const onClear = () => {
    const doClear = async () => {
      await clearSpot();
      setSpot(null);
    };
    if (Platform.OS === 'web') return void doClear();
    Alert.alert('Clear parking spot?', 'You will not be able to navigate back to it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: doClear },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <SafeAreaView style={styles.screen}>
        {!loaded ? (
          <View style={[styles.center, { flex: 1 }]}>
            <ActivityIndicator color={t.secondary} />
          </View>
        ) : spot ? (
          <>
            <View style={styles.hero}>
              <Text style={[type.caption, { color: t.accent }]}>Parked</Text>
              <Text style={[type.largeTitle, { color: t.label, marginTop: 4 }]}>{formatAgo(spot.savedAt).replace(/^./, (c) => c.toUpperCase())}</Text>
            </View>

            <Glass style={{ marginTop: 20 }}>
              <Row label="Saved" value={formatTime(spot.savedAt)} />
              <Row label="Accuracy" value={spot.accuracy != null ? `±${formatDistance(spot.accuracy, units)}` : '—'} />
              <Row label="Location" value={formatCoords(spot)} mono last />
            </Glass>

            <View style={{ flex: 1 }} />

            <View style={styles.footer}>
              <Button kind="primary" label="Find My Car" onPress={() => router.push('/find')} />
              <View style={styles.rowButtons}>
                <Button label="Update Spot" onPress={onSave} busy={saving} style={{ flex: 1 }} />
                <Button kind="destructive" label="Clear" onPress={onClear} style={{ flex: 1 }} />
              </View>
            </View>
          </>
        ) : (
          <>
            <View style={styles.hero}>
              <Text style={[type.largeTitle, { color: t.label }]}>Just parked?</Text>
              <Text style={[type.callout, { color: t.secondary, marginTop: 6 }]}>Save this spot and Parkhere will walk you back to it.</Text>
            </View>
            <View style={[styles.center, { flex: 1 }]}>
              <SaveDial saving={saving} onPress={onSave} />
              <Text style={[type.headline, { color: t.label, marginTop: 28 }]}>{saving ? 'Getting a precise fix…' : 'Save Parking Spot'}</Text>
              <Text style={[type.footnote, { color: t.secondary, marginTop: 4 }]}>{saving ? (progress?.accuracy != null ? `Hold still · ±${formatDistance(progress.accuracy, units)} from ${progress.fixes} fixes` : 'Hold still for a moment') : 'Tap the dial'}</Text>
              {error && (
                <Pressable onPress={() => Linking.openSettings()} style={{ marginTop: 20 }}>
                  <Text style={[type.footnote, { color: t.orange, textAlign: 'center', maxWidth: 280 }]}>{error}</Text>
                </Pressable>
              )}
            </View>
          </>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  center: { alignItems: 'center', justifyContent: 'center' },
  hero: { marginTop: 28 },
  dialWrap: { width: 260, height: 260, alignItems: 'center', justifyContent: 'center' },
  dialCore: {
    width: 150,
    height: 150,
    borderRadius: 75,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  dialP: { fontFamily: font.bold, fontSize: 72, lineHeight: 84, letterSpacing: -2 },
  footer: { gap: 10, paddingBottom: 12 },
  rowButtons: { flexDirection: 'row', gap: 10 },
});
