import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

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
  if (!building) {
    const files = new Set([...refs.keys(), 'index.json', ...[...ids].map(id => id + '.json')]);
    const directories = new Set();
    for (const key of refs.keys()) {
      const [id] = key.split('/');
      directories.add(id);
      directories.add(id + '/hubs');
    }
    for (const file of readdirSync(dir, { withFileTypes: true, recursive: true })) {
      const key = relative(dir, join(file.parentPath, file.name)).replaceAll('\\', '/');
      if (file.isFile() && files.delete(key)) continue;
      if (file.isDirectory() && directories.delete(key)) continue;
      throw new Error('Unexpected catalog file: ' + key);
    }
    if (files.size) throw new Error('Missing catalog file: ' + files.values().next().value);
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
}

export function buildHubFiles(source, output, ids) {
  const refs = new Map();
  for (const id of ids) {
    const assembly = JSON.parse(readFileSync(join(output, id + '.json')));
    for (const [key, count] of hubReferences(assembly)) refs.set(key, count);
    const folder = join(source, id, 'hubs');
    if (lstatSync(folder, { throwIfNoEntry: false })) {
      if (!lstatSync(folder).isDirectory()) throw new Error('Invalid hub folder for ' + id);
      for (const file of readdirSync(folder)) {
        if (!refs.has(id + '/hubs/' + file)) throw new Error('Unlisted public hub: ' + id + '/' + file);
      }
    }
  }
  checkHubFiles(source, ids, refs, true);
  for (const key of refs.keys()) {
    const [id] = key.split('/');
    for (const part of [id, id + '/hubs']) {
      const path = join(output, part);
      if (!lstatSync(path, { throwIfNoEntry: false })) mkdirSync(path);
      if (!lstatSync(path).isDirectory()) throw new Error('Invalid output directory: ' + path);
    }
    const dest = join(output, key);
    const existing = lstatSync(dest, { throwIfNoEntry: false });
    if (existing && !existing.isFile()) throw new Error('Invalid output: ' + key);
    const input = join(source, key);
    if (!existing || !readFileSync(dest).equals(readFileSync(input))) copyFileSync(input, dest);
  }
  checkHubFiles(output, ids, refs);
  return refs.size;
}
