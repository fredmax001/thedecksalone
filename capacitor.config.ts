import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'decksalone.com',
  appName: 'Deck Salone',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: [
      'https://decksalone.com',
      'https://*.decksalone.com',
      'https://img.hearthis.at',
      'https://*.hearthis.at',
      'https://*.googleusercontent.com',
      'https://images.unsplash.com'
    ],
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#000000',
    preferredContentMode: 'mobile',
    handleApplicationURL: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      launchAutoHide: true,
      launchFadeOutDuration: 300,
      backgroundColor: '#000000',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_INSIDE',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#000000',
    },
    Keyboard: {
      resize: 'native',
      style: 'DARK',
      resizeOnFullScreen: true,
      autoBackdropColor: 'auto',
    },
  },
};

export default config;
