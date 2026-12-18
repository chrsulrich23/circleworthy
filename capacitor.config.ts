import { brand } from "./shared/brand";

/**
 * Capacitor-ready wrapper. The web build in `dist` is the app.
 * When you are ready for the stores:
 *   npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
 *   npx cap add ios
 *   npx cap add android
 *   npm run build && npx cap sync
 */
const config = {
  appId: "com.circleworthy.app",
  appName: brand.name,
  webDir: "dist",
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
  ios: {
    contentInset: "automatic",
  },
};

export default config;
