const config = {
  appId: 'io.veloxhud.app',
  appName: 'VeloxHUD',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#000000',
    allowMixedContent: false,
  },
} as const;

export default config;
