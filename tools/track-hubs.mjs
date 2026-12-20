import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';

const base = 'https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/';

// Only explicitly linked files in this assembly's folder belong to the publisher.
// External and legacy hubs remain links and never trigger a network request here.
export function hubReferences(assembly) {
  const refs = new Map();
  const prefix = assembly.id + '/hubs/';
  for (const hub of assembly.publicHubList ?? []) {
    if (!hub.url?.startsWith(base)) continue;
    const key = hub.url.slice(base.length);
    if (!key.startsWith(prefix) || !/^[a-z0-9][a-z0-9_-]*\.json$/.test(key.slice(prefix.length)) ||
        refs.has(key) || hub.oldHubFormat || !Number.isSafeInteger(hub.numTracks) || hub.numTracks < 1) {
      throw new Error('Invalid or duplicate public hub for ' + assembly.id + ': ' + key);
    }
    refs.set(key, hub.numTracks);
  }
  return refs;
}

const record = value => value && typeof value === 'object' && !Array.isArray(value);

// These files are addressed directly by the browser. Their names never come
// from directory traversal, user data, or a new field in an assembly's JSON.
const formats = { chip: 'bigWig', signals: 'bigWig', hic: 'hic', other: 'bigBed' };
const collections = new Map();
for (const genome of ['hg38', 'hg19', 'mm10', 'mm9', 'dm6', 'ce11']) {
  const categories = genome === 'mm9' ? ['signals', 'hic'] :
    ['dm6', 'ce11'].includes(genome) ? ['chip', 'other'] : Object.keys(formats);
  for (const category of categories) {
    collections.set(genome + '/collections/encode-' + category + '.json', { genome, category });
  }
}
export const isCollection = key => collections.has(key);
const limit = 32 * 1024 * 1024;
const filePath = /^\d{4}\/(?:0[1-9]|1[0-2])\/(?:0[1-9]|[12]\d|3[01])\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function validDate(date) {
  const iso = date.replaceAll('/', '-');
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(iso);
}

export function checkCollection(key, body, seen = new Set()) {
  const expected = collections.get(key);
  if (!expected || body.length > limit) throw new Error('Invalid collection path or size: ' + key);
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  if (!record(data) || Object.keys(data).length !== 3 || data.genome !== expected.genome ||
      data.category !== expected.category || !Array.isArray(data.rows) || !data.rows.length || data.rows.length > 100000) {
    throw new Error('Invalid collection: ' + key);
  }
  for (const [i, row] of data.rows.entries()) {
    if (!Array.isArray(row) || row.length !== 11 ||
        row.some(value => typeof value !== 'string' || value.length > 1024 || value.trim() !== value || /\p{Cc}/u.test(value)) ||
        !/^ENCFF[A-Z0-9]{6}$/.test(row[0]) || seen.has(row[0]) || row[7] !== formats[data.category] ||
        !/^ENCSR[A-Z0-9]{6}$/.test(row[9]) || !filePath.test(row[10]) ||
        !validDate(row[10].slice(0, 10))) {
      throw new Error('Invalid or duplicate ENCODE row ' + (i + 1) + ' in ' + key);
    }
    seen.add(row[0]);
  }
}

function checkTracks(key, body, count) {
  const tracks = JSON.parse(body);
  const [id] = key.split('/');
  if (!Array.isArray(tracks) || tracks.length !== count) throw new Error('Check numTracks for ' + key);
  const seen = new Set();
  for (const [i, track] of tracks.entries()) {
    if (!record(track) || typeof track.name !== 'string' || !track.name.trim() || seen.has(track.name) ||
        typeof track.type !== 'string' || !track.type.trim() || track.showOnHubLoad ||
        ('metadata' in track && !record(track.metadata)) || ('options' in track && !record(track.options)) ||
        (track.genome ?? id) !== id || (track.metadata?.genome ?? id) !== id) {
      throw new Error('Check name, type, assembly and visibility for track ' + (i + 1) + ' in ' + key);
    }
    seen.add(track.name);
    const urls = [track.url];
    if ('indexUrl' in track) urls.push(track.indexUrl);
    for (const field of ['searchIndex', 'searchTrix', 'searchTrixIndex']) {
      if (field in (track.options ?? {})) urls.push(track.options[field]);
    }
    for (const value of urls) {
      const url = typeof value === 'string' && !/[\s\\]/.test(value) && URL.parse(value);
      if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw new Error('Expected a permanent public HTTPS file for track ' + (i + 1) + ' in ' + key);
      }
    }
  }
}

// Validate every path component before reading or copying files. The required
// keys come from the compiled assembly, never from an arbitrary recursive glob.
export function checkHubFiles(dir, ids, refs, building = false) {
  const keys = [...collections.keys()].filter(key => ids.has(collections.get(key).genome));
  if (!building) {
    const files = new Set([...refs.keys(), ...keys, 'index.json', ...[...ids].map(id => id + '.json')]);
    const directories = new Set();
    for (const key of [...refs.keys(), ...keys]) {
      const [id, folder] = key.split('/');
      directories.add(id);
      directories.add(id + '/' + folder);
    }
    for (const file of readdirSync(dir, { withFileTypes: true, recursive: true })) {
      const key = relative(dir, join(file.parentPath, file.name)).split(sep).join('/');
      if (file.isFile() && files.delete(key)) continue;
      if (file.isDirectory() && directories.delete(key)) continue;
      throw new Error('Unexpected catalog file: ' + key);
    }
    if (files.size) throw new Error('Missing catalog file: ' + files.values().next().value);
    const seen = new Set();
    for (const key of keys) checkCollection(key, readFileSync(join(dir, key)), seen);
  }
  for (const [key, count] of refs) {
    const path = join(dir, key);
    if (building) {
      const id = key.split('/')[0];
      if (!lstatSync(join(dir, id)).isDirectory() || !lstatSync(join(dir, id, 'hubs')).isDirectory() ||
          !lstatSync(path).isFile()) throw new Error('Expected a regular hub file: ' + key);
    }
    checkTracks(key, readFileSync(path), count);
  }
  return keys;
}

export function buildHubFiles(source, output, ids) {
  const refs = new Map();
  for (const id of ids) {
    if (!lstatSync(join(source, id)).isDirectory()) throw new Error('Invalid source directory for ' + id);
    const assembly = JSON.parse(readFileSync(join(output, id + '.json')));
    for (const [key, count] of hubReferences(assembly)) refs.set(key, count);
    const folder = join(source, id, 'hubs');
    if (lstatSync(folder, { throwIfNoEntry: false })) {
      if (!lstatSync(folder).isDirectory()) throw new Error('Invalid hub folder for ' + id);
      for (const file of readdirSync(folder)) {
        if (!refs.has(id + '/hubs/' + file)) throw new Error('Unlisted public hub: ' + id + '/' + file);
      }
    }
    const data = join(source, id, 'collections');
    if (lstatSync(data, { throwIfNoEntry: false })) {
      if (!lstatSync(data).isDirectory()) throw new Error('Invalid collection folder for ' + id);
      for (const file of readdirSync(data, { withFileTypes: true })) {
        if (!file.isFile() || !file.name.endsWith('.json.gz') ||
            !isCollection(id + '/collections/' + file.name.slice(0, -3))) {
          throw new Error('Unexpected collection source: ' + id + '/' + file.name);
        }
      }
    }
  }
  const keys = checkHubFiles(source, ids, refs, true);
  const seen = new Set();
  for (const key of [...refs.keys(), ...keys]) {
    const [id, folder] = key.split('/');
    let body;
    if (isCollection(key)) {
      const path = join(source, key + '.gz');
      if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error('Missing collection: ' + key);
      body = gunzipSync(readFileSync(path), { maxOutputLength: limit });
      checkCollection(key, body, seen);
    } else {
      body = readFileSync(join(source, key));
    }
    for (const part of [id, id + '/' + folder]) {
      const path = join(output, part);
      if (!lstatSync(path, { throwIfNoEntry: false })) mkdirSync(path);
      if (!lstatSync(path).isDirectory()) throw new Error('Invalid output directory: ' + path);
    }
    const dest = join(output, key);
    const existing = lstatSync(dest, { throwIfNoEntry: false });
    if (existing && !existing.isFile()) throw new Error('Invalid output: ' + key);
    if (!existing || !readFileSync(dest).equals(body)) writeFileSync(dest, body);
  }
  checkHubFiles(output, ids, refs);
  return { hubs: refs.size, collections: keys.length };
}
