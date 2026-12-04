import { Inter_200ExtraLight, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { useTheme } from '../theme';

export default function RootLayout() {
  const t = useTheme();
  const [loaded, error] = useFonts({ Inter_200ExtraLight, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });

  // Hold the first frame until Inter is ready so text doesn't flash in the system font.
  if (!loaded && !error) return <View style={{ flex: 1, backgroundColor: t.window }} />;

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.window }, animation: 'slide_from_right' }} />
    </>
  );
}
