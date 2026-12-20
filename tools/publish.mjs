#!/usr/bin/env node
// Compare a validated build to the public catalog. Only the main job can apply it.
import { checkCollection, checkHubFiles, hubReferences, isCollection } from './track-hubs.mjs';
import { execFile } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { isDeepStrictEqual, promisify } from 'node:util';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const run = promisify(execFile);
const bucket = 'washu-track-host';
const prefix = 'public/eg3/genomes/';
const origin = 'https://epigenomegateway.wustl.edu';
const index = 'index.json';

function assemblies(body) {
  const catalog = JSON.parse(body);
  if (catalog.schemaVersion !== 2) throw new Error('Unexpected catalog schema');
  const ids = new Set(catalog.hubs.flatMap(h => h.species.flatMap(s => s.assemblies)));
  if (!ids.size) throw new Error('Empty catalog');
  for (const id of ids) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id) || id === 'index') {
      throw new Error('Invalid assembly ID');
    }
  }
  return ids;
}

async function readPublic(name, allowMissing) {
  const url = 'https://' + bucket + '.s3.amazonaws.com/' + prefix + name;
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        headers: { Origin: origin }, redirect: 'error', signal: AbortSignal.timeout(20000),
      });
      // Without ListBucket, S3 can return 403 for a missing key. New objects
      // must still use If-None-Match.
      if (allowMissing && [403, 404].includes(response.status)) return null;
      if (response.status !== 200) throw new Error('HTTP ' + response.status);
      const etag = response.headers.get('etag');
      const cors = response.headers.get('access-control-allow-origin');
      if (!etag || !['*', origin].includes(cors) ||
          response.headers.get('content-type') !== 'application/json' ||
          response.headers.get('cache-control') !== 'no-cache') {
        throw new Error('Check ETag, CORS, Content-Type and Cache-Control');
      }
      if (isCollection(name) && response.headers.get('content-encoding') !== 'gzip') {
        throw new Error('Expected gzip Content-Encoding');
      }
      // Fetch decodes the HTTP content encoding. Compare the portable JSON
      // bytes even if compression levels or zlib versions differ.
      return { body: Buffer.from(await response.arrayBuffer()), etag };
    } catch (error) {
      if (attempt >= 2 || (response && response.status < 500 && ![200, 429].includes(response.status))) {
        throw new Error('Cannot read ' + name + ' (' + error.message + ')');
      }
      await delay(500 * 2 ** attempt);
    }
  }
}

export function putArguments(name, path, etag) {
  return [
    's3api', 'put-object', '--bucket', bucket, '--key', prefix + name,
    '--region', 'us-east-1', '--body', path,
    '--content-type', 'application/json', '--cache-control', 'no-cache',
    ...(isCollection(name) ? ['--content-encoding', 'gzip'] : []),
    ...(etag === null ? ['--if-none-match', '*'] : ['--if-match', etag]),
  ];
}

async function checkMain() {
  const { stdout } = await run('gh', ['api', 'repos/twlab/eg3-genomes/commits/main', '--jq', '.sha']);
  if (stdout.trim() !== process.env.GITHUB_SHA) throw new Error('A newer commit is on main');
}

export async function publish(directory, { read = readPublic, put, checkHead } = {}) {
  const dir = resolve(directory);
  const files = readdirSync(dir, { withFileTypes: true });
  if (!files.some(f => f.name === index && f.isFile())) {
    throw new Error('Expected a catalog with a regular index.json');
  }
  const local = name => readFileSync(join(dir, name));
  const desired = local(index);
  const ids = assemblies(desired);
  const names = [...ids].sort().map(id => id + '.json');
  const refs = new Map();
  const liveHubs = new Set();
  const regular = new Set(files.filter(file => file.isFile()).map(file => file.name));
  for (const name of names) {
    if (!regular.has(name)) throw new Error('Missing assembly ' + name);
    const assembly = JSON.parse(local(name));
    if (assembly.id !== name.slice(0, -5) || !assembly.chromosomes?.length || !Array.isArray(assembly.chromosomes)) {
      throw new Error('Invalid assembly ' + name);
    }
    for (const [key, count] of hubReferences(assembly)) refs.set(key, count);
  }
  const collections = checkHubFiles(dir, ids, refs);
  const hubs = [...refs.keys()].sort();
  const expected = new Set([...hubs, ...collections, ...names, index]);

  const previous = await read(index, false);
  const existing = assemblies(previous.body);
  for (const id of existing) {
    if (!ids.has(id)) throw new Error('Refusing to remove published assembly ' + id);
  }

  // Finish preflight for the entire catalog before the first write.
  const changes = new Map();
  const queue = names.values();
  async function compare() {
    for (const name of queue) {
      const id = name.slice(0, -5);
      const body = local(name);
      const assembly = JSON.parse(body);
      const current = await read(name, !existing.has(id));
      if (!current) {
        if (existing.has(id)) throw new Error('Missing live assembly ' + name);
        changes.set(name, null);
      } else {
        const live = JSON.parse(current.body);
        if (existing.has(id)) for (const key of hubReferences(live).keys()) liveHubs.add(key);
        if (body.equals(current.body)) continue;
        if (!existing.has(id) || live.id !== id ||
            !isDeepStrictEqual(live.chromosomes, assembly.chromosomes)) {
          throw new Error('Unlisted file or incompatible coordinates for ' + name);
        }
        changes.set(name, current.etag);
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, compare));
  // A retry may find a hub already verified but not yet linked from its assembly.
  for (const key of hubs) {
    const current = await read(key, !liveHubs.has(key));
    if (!current) {
      if (liveHubs.has(key)) throw new Error('Missing live hub ' + key);
      changes.set(key, null);
    } else if (!local(key).equals(current.body)) {
      if (!liveHubs.has(key)) throw new Error('Unlisted hub ' + key);
      changes.set(key, current.etag);
    }
  }
  // Collections have a fixed allowlist rather than entries in index.json.
  // Never replace an unrelated object that happens to occupy an allowed key.
  for (const key of collections) {
    const current = await read(key, true);
    if (!current) {
      changes.set(key, null);
    } else if (!local(key).equals(current.body)) {
      checkCollection(key, current.body);
      changes.set(key, current.etag);
    }
  }
  if (!desired.equals(previous.body)) changes.set(index, previous.etag);
  const changed = [...expected].filter(name => changes.has(name));

  if (put) {
    await checkHead();
    // Index comes last. A failed write or public readback stops the run.
    for (const name of changed) {
      if (name === index) await checkHead();
      console.log('Publishing ' + name);
      if (isCollection(name)) {
        // The downloadable artifact stays plain JSON for static mirrors.
        const temp = mkdtempSync(join(tmpdir(), 'eg3-encode-'));
        try {
          const compressed = join(temp, 'body.gz');
          writeFileSync(compressed, gzipSync(local(name), { level: 9 }));
          await put(name, compressed, changes.get(name));
        } finally {
          rmSync(temp, { recursive: true, force: true });
        }
      } else {
        await put(name, join(dir, name), changes.get(name));
      }
      if (!local(name).equals((await read(name, false)).body)) {
        throw new Error('Public verification failed for ' + name);
      }
    }
  }
  return { changed, total: expected.size };
}

async function main() {
  const [, , directory, flag, ...extra] = process.argv;
  const apply = flag === '--apply';
  if (!directory || (flag && !apply) || extra.length) {
    throw new Error('Usage: node tools/publish.mjs <catalog-directory> [--apply]');
  }
  const env = process.env;
  if (apply && (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REPOSITORY !== 'twlab/eg3-genomes' ||
      env.GITHUB_REF !== 'refs/heads/main' || !['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME))) {
    throw new Error('Only the main publishing job can apply changes');
  }
  const { changed, total } = await publish(directory, apply ? {
    put: (name, path, etag) => run('aws', putArguments(name, path, etag)),
    checkHead: checkMain,
  } : {});
  const summary = [
    apply ? '## S3 publication' : '## Dry run (read only)',
    '',
    total + ' files checked. ' + changed.length + (apply ? ' published and verified. ' : ' would change. ') +
      (total - changed.length) + ' unchanged.',
    '',
    ...changed.map(name => '- `' + name + '`'),
  ].join('\n') + '\n';
  console.log(summary);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
