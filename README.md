# CarPin

**Save where you parked with one tap, then walk back to it by following one big arrow.**

## The problem

You park in a big lot, a stadium, a mall garage or an unfamiliar neighbourhood. Two hours later you have no idea where the car is.

The usual tools don't fit this job:

- **Map apps** can drop a pin, but then you're reading a map on a small screen, working out which way you're facing, and getting walking directions built for streets, not parking lots.
- **"Car finder" apps** usually draw a straight line to the car. A straight line runs through buildings, fences and highways, and it says nothing about where to turn.
- **Phone GPS lies at close range.** A fix can be 10–30 m off, so many apps say "you've arrived" while the car is still a row away, or point the wrong way when you're standing next to it.
- **The phone's compass is easily thrown off** by cars, steel structures and the phone itself, so the arrow can point confidently in the wrong direction.

## The solution

CarPin does one thing: it gets you back to your car on foot, with no map to read.

1. **Save.** Tap *Save Parking Spot*. The app listens to GPS for a few seconds, rejects bad fixes and averages the good ones, so the saved spot is better than a single reading. It's stored on the phone, with the time you parked.
2. **Find.** Tap *Find My Car*. You get a large arrow, the distance left (metres/km or feet/miles), and plain cues like *"Turn left in 15 m"*, *"Continue straight"* and *"You have arrived"*.
3. **Follow real paths.** The arrow follows an actual walking route from OpenStreetMap, so it bends around buildings and fences and tells you where to turn. If you wander off the route, it reroutes.
4. **Trust the arrow.** Your position is filtered to smooth out GPS jumps. The compass is corrected by your real walking direction, which cancels magnetic interference. Near the car the arrow switches to pointing straight at it, and it fades when GPS is too imprecise to point reliably, instead of guessing.
5. **Arrive for real.** Arrival is only declared within a radius set by how accurate the GPS actually is, and it needs consecutive confirming fixes, so a single GPS jump can't trigger it.

No account and no tracking. Your parking spot is stored only on the phone. The only network request asks the routing server for a walking route, which means sending it your current position and the car's.

Built with Expo / React Native and works on Android and iOS. Routes come from a free public OSRM server, or one you host yourself (see below).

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

The APK lands in `android/app/build/outputs/apk/release/app-release.apk`.

## Google Play (AAB)

```powershell
cd android; .\gradlew.bat bundleRelease
```

The bundle lands in `android/app/build/outputs/bundle/release/app-release.aab`. Don't pass the architectures flag here: Play needs every architecture and sends each phone only its own.

**Signing.** Release builds are signed with your Play *upload key* by [`plugins/withReleaseSigning.js`](plugins/withReleaseSigning.js), which reads it from Gradle properties outside the repo (`%USERPROFILE%\.gradle\gradle.properties`):

```properties
CARPIN_UPLOAD_STORE_FILE=C:/Users/<you>/keystores/carpin-upload.jks
CARPIN_UPLOAD_KEY_ALIAS=carpin-upload
CARPIN_UPLOAD_STORE_PASSWORD=...
CARPIN_UPLOAD_KEY_PASSWORD=...
```

Create the key once with `keytool -genkeypair -keystore carpin-upload.jks -alias carpin-upload -keyalg RSA -keysize 2048 -validity 10000` (keytool ships with Android Studio in `jbr\bin`). Back up the `.jks` file and its password: every update must be signed with it. Without these properties, release builds fall back to the debug key with a warning. That's fine for sideloading an APK, but Play rejects it.

Play App Signing re-signs the app with Google's own *app signing key*. The upload key is only how Play knows an upload came from you.

Bump `version` (and `android.versionCode`) in `app.json` for every upload.

## Checks

```bash
npm run typecheck
npx expo lint
```
