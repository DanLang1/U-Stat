const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

// maestro-runner writes reports and screenshots under .maestro/ during a run, and Expo rewrites
// .expo/devices.json whenever an app connects. If Metro watched them, each write would push a hot
// update to every simulator, whose "Refreshing..." banner covers the top of the screen and takes the
// taps meant for the buttons under it.
config.resolver.blockList = [
  ...[config.resolver.blockList ?? []].flat(),
  /(^|[\\/])\.maestro[\\/]/,
  /[\\/]\.expo[\\/]devices\.json$/,
];

module.exports = config;
