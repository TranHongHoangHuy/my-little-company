import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'vn.mylittlecompany.app',
  appName: 'My Little Company',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
