module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Reanimated/Worklets removed from Expo Go path — they crash with
    // "Cannot read property 'bytecode' of undefined" on NativeWorklets.
    plugins: [],
  };
};
