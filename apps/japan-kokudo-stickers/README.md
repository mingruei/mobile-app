# 日本國道貼紙收集帳

以 **V-Country 国道ステッカー** 為主的一般國道收集帳（Expo / React Native）。

- 459 條一般國道列表與進度
- OpenStreetMap 路線標示（不做導航、不做販售點地圖）
- 其它道路標誌貼紙上傳
- 北海道路線可附帶「北海道國道貼紙」（盾形、常含道之駅名；與 V-Country 不同）

## Bundle ID

`com.invisibleworkshop.japankokudo`

## Version

- Marketing version：`1.0.0`（`app.config.ts` → `version`）
- iOS build：`4`（`ios.buildNumber`）
- Android：`versionCode` `1`

## Scripts

```bash
npm run kokudo:start
npm run kokudo:test
npm run kokudo:tsc
```

## 上架 App Store（本機 Xcode）

Bundle ID：`com.invisibleworkshop.japankokudo`（version `1.0.0`／build 見 `app.config.ts`）。

### 1. 產生 production iOS 專案並開 Xcode

```bash
npm run kokudo:xcode
```

會用 `EAS_BUILD_PROFILE=production` prebuild（不含 `expo-dev-client`），並打開 `ios/app.xcworkspace`。

### 2. 在 Xcode 裡 Archive 上傳

1. 上方 scheme 選 **app**，裝置選 **Any iOS Device (arm64)**（不要選 Simulator）。
2. 左側點專案 → **Signing & Capabilities** → Team 選 `VHX5NF3JWK`；確認 Bundle Identifier 為 `com.invisibleworkshop.japankokudo`。
3. 選單 **Product → Archive**。
4. Organizer 出現後 → **Distribute App** → **App Store Connect** → **Upload**。
5. 到 [App Store Connect](https://appstoreconnect.apple.com/) 選這次 build，補完隱私權／截圖等後送審。

每次送新包記得先把 `ios.buildNumber` +1。

### 備選：EAS 雲端建置

```bash
npm run kokudo:build:ios
npm run kokudo:submit:ios
```

## 上架 Google Play

Package：`com.invisibleworkshop.japankokudo`（`version` `1.0.0` / `versionCode` `1`）。

本機 release 簽名讀 `android/keystore.properties`（已 gitignore；`storeFile` 須為絕對路徑）。`withAndroidReleaseSigning` 會在 prebuild 後接到 Gradle。

### 本機建 AAB（用現有 keystore）

```bash
npm run kokudo:build:android:local
```

產出大致在：

`apps/japan-kokudo-stickers/android/app/build/outputs/bundle/release/`

再到 Play Console → Internal testing → 手動上傳 `.aab`。

### 雲端 EAS 建置

`keystore.properties` **不會**進 EAS。若要雲端也用同一把 key：

```bash
cd apps/japan-kokudo-stickers
npx eas credentials -p android
# 選 production → Set up a new keystore → Upload / assign existing
```

然後：

```bash
npm run kokudo:build:android
npm run kokudo:submit:android
```

## iOS / Android development

This app uses **Expo Dev Client** (not Expo Go). It depends on custom native modules (`react-native-document-scanner-plugin`, `expo-dev-client`), so Expo Go cannot open the Metro QR code.

```bash
# First time (or after native dependency changes): build + install dev client
npm run kokudo:ios
# or: npm run kokudo:android

# Daily development: start Metro, then open the installed 「日本國道貼紙收集帳」app
npm run kokudo:start
```

Do **not** expect Expo Go to scan the QR. Open the installed native app (or press `i` / `a` in the Expo CLI after the dev client is installed).

### Xcode 27 / Device Hub

Xcode 27 replaced `Simulator.app` with **Device Hub**. This repo patches `@expo/cli` (SDK 54) so `npm run kokudo:ios` can open Device Hub. If launch still fails:

```bash
open -a DeviceHub
xcrun simctl boot "iPhone 17"   # or any available device
npm run kokudo:ios -- --device "iPhone 17"
```

路線目錄：

```bash
npm run build:routes -w japan-kokudo-stickers
```

OSM 路線幾何（Overpass → 簡化 polyline）：

```bash
# 先小樣驗證
npm run build:route-geometries:sample -w japan-kokudo-stickers

# 全 459 條（分批打 Overpass，較久）
npm run build:route-geometries -w japan-kokudo-stickers

# 只用本機 cache
node apps/japan-kokudo-stickers/scripts/build-route-geometries.mjs --offline
```

輸出：`assets/route-geometries.json`（© OpenStreetMap contributors / ODbL）。  
原始 Overpass 回應快取在 `data-source/osm-overpass-cache/`。
