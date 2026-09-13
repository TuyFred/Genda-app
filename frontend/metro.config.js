const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Avoid Windows "spawn EPERM" when Metro's jest-worker can't fork
config.maxWorkers = 1;

module.exports = config;
