# Parkhere

Save where you parked with one tap, then walk back to it with a single big arrow. There is no map: just turn-by-turn cues that follow real footpaths.

## Run it

```bash
npm install
npx expo start        # scan the QR code with Expo Go on your phone
```

Every native module the app uses (location, sensors, haptics, svg, keep-awake, async-storage) ships in Expo Go, so you don't need a dev build. The compass and GPS only work on a real device. A simulator or the browser has no heading, so the arrow falls back to pointing relative to north.

## How guidance works

| Piece | File |
| --- | --- |
| Save spot (watches GPS ~5 s, keeps the best fix) | `src/app/index.tsx` |
| Find My Car screen (arrow, cue, distance) | `src/app/find.tsx` |
| Guidance loop: routing, snapping, off-route, arrival | `src/hooks/useGuidance.ts` |
| Compass (`watchHeadingAsync`, magnetometer fallback) | `src/hooks/useHeading.ts` |
| Router clients and route geometry | `src/lib/routing.ts` |

- **The route comes from OSRM's foot profile.** The real car position is appended after the router's snapped endpoint, so the last stretch across a parking lot is still guided. Your walking direction is sent along so the route starts on the path you're actually on.
- **The arrow aims 12 m ahead along the path**, not at the car, so it bends around corners and buildings. Within 40 m of the car it points straight at the car instead.
- **Position is filtered.** Each GPS fix is weighted by its reported accuracy, and jumps far outside the expected error (multipath) are rejected.
- **Heading is the compass corrected by GPS.** While you walk, the gap between the GPS course and the compass is learned and applied, which cancels magnetic interference from cars and steel.
- **Rerouting** happens when you're off the path by more than max(20 m, 2.5 × position error) for 2 fixes in a row, with an 8 s cooldown.
- **Arrival** triggers within 6–12 m of the car, depending on the combined error of your position and the saved spot. It clears again past 25 m.
- **Offline** (router unreachable), the app shows a straight-line arrow and retries every 30 s.

## Routing server (`.env.local`)

The app uses the public FOSSGIS OSRM foot server: free, HTTPS, no key, and worldwide. It's a shared community server under a fair-use policy, so it suits personal use, not a public app.

```bash
EXPO_PUBLIC_OSRM_URL=https://routing.openstreetmap.de/routed-foot
```

The URL is built into the app when it's bundled. After changing it, restart `npx expo start --clear` or rebuild the APK.

## Local OSRM server (Docker, optional)

You can run the same router on this PC with OpenStreetMap data for Tunisia, for testing or as a base for self-hosting.

```powershell
.\osrm\setup.ps1                                   # download extract + build the foot graph (re-run to refresh map data)
docker compose -f osrm/docker-compose.yml up -d    # serve on port 5050
```

To cover a different area, pass a Geofabrik path, e.g. `.\osrm\setup.ps1 -Region europe/germany/berlin`. To use it from the phone, set `EXPO_PUBLIC_OSRM_URL=http://<this PC's LAN IP>:5050`. That only works on the same Wi-Fi. Release builds allow plain HTTP for this (`usesCleartextTraffic` in `app.json`).

## Android APK

```powershell
npx expo prebuild --platform android
cd android; .\gradlew.bat assembleRelease "-PreactNativeArchitectures=arm64-v8a"
```

**Windows:** the native build needs long file paths. Turn on Windows long paths and use CMake 3.31+ from the Android SDK (`sdkmanager "cmake;3.31.6"`), since the SDK's default CMake 3.22 ships a Ninja that ignores long paths. Prebuild deletes `android/local.properties`, so after every prebuild recreate it:

```
sdk.dir=C\:/Users/<you>/AppData/Local/Android/Sdk
cmake.dir=C\:/Users/<you>/AppData/Local/Android/Sdk/cmake/3.31.6
```

`-PreactNativeArchitectures=arm64-v8a` builds for 64-bit phones only (about 4× faster). Leave it off for a universal APK.

The APK lands in `android/app/build/outputs/apk/release/app-release.apk`. It's signed with the debug key, which is fine for installing on your own phone. Publishing to Google Play needs your own release keystore.

## Checks

```bash
npm run typecheck
npx expo lint
```
