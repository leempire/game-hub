/* global __dirname */
const { Buffer } = require('node:buffer');
// Android 构建只保留签入包内的内容清单和本地 URI。Web 仍走标准 Metro 资源解析。
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { getAssetSize } = require('metro/private/Assets');

const media = path.join(__dirname, 'assets');
const output = path.join(__dirname, 'game-pack-build');
const destination = path.resolve(__dirname, '../server/data/game-packs');
const audio = /\.(wav|mp3)$/;
const supported = /\.(png|webp|jpg|mp3|wav)$/;
const digest = data => createHash('sha256').update(data).digest('hex');

const groups = {
  cape: ['cape'],
  ridge: ['ridge', 'ridge_trips', 'cape/clouds.jpg'],
  wild: ['wild', 'terrain', 'ridge/pines.wav', 'ridge/canopy.wav',
    'ridge/shore.wav', 'ridge/leaf.wav', 'ridge/water.wav'],
  harvest: ['harvest', 'terrain', 'ridge/pines.wav', 'ridge/canopy.wav'],
  revolution: ['revolution'],
  starfall: ['starfall'],
  isle_pack: ['isle_pack'],
  abyss: ['abyss'],
  masque: ['masque'],
  paperwing: ['paperwing', 'cape/clouds.jpg'],
};

function contains(group, file) {
  if (group === 'terrain') return (file.startsWith('ridge/') && !audio.test(file)) || file === 'cape/clouds.jpg';
  return file.startsWith(group + '/') || file === group;
}

function atomicWrite(file, data) {
  if (fs.existsSync(file) && fs.readFileSync(file).equals(Buffer.from(data))) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const stage = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(stage, data);
  fs.renameSync(stage, file);
}

function collect(folder = media) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) return collect(file);
    return entry.isFile() && supported.test(entry.name) ? [file] : [];
  }).sort();
}

function compile({ generate = false, publish = false, directory = destination } = {}) {
  const files = new Map();
  const packs = Object.fromEntries(Object.keys(groups).map(game => [game, {}]));
  // 每份压缩地形直接取自服务端的离线构建产物，安卓和服务端共享同一份二进制。
  const relief = {};
  const hills = path.resolve(__dirname, '../server/app/game/ridge_maps');
  const vistas = {};
  const ranges = path.resolve(__dirname, '../server/app/game/ridge_vistas');
  const lands = [hills, ranges].flatMap(folder => fs.readdirSync(folder)
    .filter(f => /^[a-z]+\.land$/.test(f)).sort().map(f => path.join(folder, f)));
  for (const file of [...collect(), ...lands]) {
    const terrain = path.extname(file) === '.land';
    const vista = path.dirname(file) === ranges;
    const key = terrain ? (vista ? 'ridge_trips/vistas/' : 'ridge_trips/')+path.basename(file) : path.relative(media, file).split(path.sep).join('/');
    const games = Object.keys(groups).filter(game => groups[game].some(group => contains(group, key)));
    if (!games.length) continue;
    const bytes = fs.readFileSync(file);
    const ext = path.extname(key);
    const name = digest(bytes) + ext;
    for (const game of games) packs[game][name] = bytes.length;
    const size = terrain ? null : getAssetSize(ext.slice(1), bytes, file);
    if (terrain) (vista ? vistas : relief)[path.basename(key, ext)] = name;
    const target = path.join(output, name + '.js');
    files.set(file, { key, name, size, target, games });
    if (generate && !terrain) {
      const args = JSON.stringify([name, size?.width ?? 0, size?.height ?? 0]);
      atomicWrite(target, "module.exports = require('../src/packSource').packSource(..."+args+");\n");
    }
    if (publish) atomicWrite(path.join(directory, name), bytes);
  }

  for (const [game, items] of Object.entries(packs)) {
    if (!Object.keys(items).length) throw Error('资源包为空 ' + game);
  }
  if (generate) atomicWrite(path.join(output, 'manifest.json'), JSON.stringify(packs) + '\n');
  if (generate) atomicWrite(path.join(output, 'vistas.json'), JSON.stringify(vistas) + '\n');
  if (generate) atomicWrite(path.join(output, 'relief.json'), JSON.stringify(relief) + '\n');
  return { packs, files, relief, vistas };
}

if (require.main === module) {
  const { packs } = compile({ generate: true, publish: process.argv.includes('--publish') });
  for (const [game, files] of Object.entries(packs)) {
    const size = Object.values(files).reduce((a, b) => a + b, 0);
    console.log(game, Object.keys(files).length, size, digest(JSON.stringify(files)).slice(0, 12));
  }
}
module.exports = { compile, groups, digest, destination, media };
