const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const { compile } = require('./pack-assets.cjs');

const config = getDefaultConfig(__dirname);
const { files } = compile({ generate: true });
const original = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === 'android' && name === '@expo/vector-icons' &&
      context.originModulePath.startsWith(path.join(__dirname, 'src') + path.sep)) {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'src/packedIcons.ts') };
  }
  if (platform === 'android' && name.startsWith('.')) {
    const asset = files.get(path.resolve(path.dirname(context.originModulePath), name));
    if (asset) return { type: 'sourceFile', filePath: asset.target };
  }
  return (original || context.resolveRequest)(context, name, platform);
};

module.exports = config;
