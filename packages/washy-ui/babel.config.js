module.exports = function (api) {
  api.cache(true);
  const expoDir = require('path').dirname(require.resolve('expo/package.json'));
  const preset = require.resolve('babel-preset-expo', { paths: [__dirname, expoDir] });
  return {
    presets: [preset],
  };
};
