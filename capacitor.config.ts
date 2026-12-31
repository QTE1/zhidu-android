import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.henanzsb.sprint120',
  appName: '河南专升本120冲刺',
  webDir: 'dist',
  loggingBehavior: 'none',
  android: { webContentsDebuggingEnabled: false },
  server: {
    androidScheme: 'https',
  },
};

export default config;
