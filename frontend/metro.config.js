const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// maplibre-gl is web-only (DOM). Native maps use MapLibre CDN inside WebView.
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    (platform === 'android' || platform === 'ios') &&
    (moduleName === 'maplibre-gl' || String(moduleName).startsWith('maplibre-gl/'))
  ) {
    return { type: 'empty' };
  }
  if (typeof defaultResolveRequest === 'function') {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
