import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import test from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { publish, putArguments } from './publish.mjs';
import { buildHubFiles } from './track-hubs.mjs';

const index = (...assemblies) => ({
  schemaVersion: 2,
  defaultHubId: 'default',
  hubs: [{ id: 'default', label: 'Tree', species: [{ name: 'Test', assemblies }] }],
});
const assembly = (id, length = 99) => ({ id, chromosomes: [{ name: 'chr1', length }] });
const hubBase = 'https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/';
const signal = { type: 'bigwig', name: 'Signal', url: 'https://example.org/signal.bw' };

function catalog(t) {
  const dir = mkdtempSync(join(tmpdir(), 'eg3-publish-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const live = new Map();
  const events = [];
  const save = (name, json) => writeFileSync(join(dir, name), JSON.stringify(json));
  let version = 0;
  function install(name, path) {
    const etag = '"' + (++version) + '"';
    const bytes = readFileSync(path);
    // Mock the transparent decoding performed by fetch on public reads.
    live.set(name, { body: name.includes('/collections/') ? gunzipSync(bytes) : bytes, etag });
  }
  for (const [name, data] of [
    ['index.json', index('a1', 'b1')], ['a1.json', assembly('a1')], ['b1.json', assembly('b1')],
  ]) {
    save(name, data);
    install(name, join(dir, name));
  }
  const io = {
    async checkHead() {},
    async read(name, allowMissing) {
      events.push('read ' + name);
      if (!live.has(name) && !allowMissing) throw new Error('Unavailable ' + name);
      return live.get(name) ?? null;
    },
    async put(name, path, etag) {
      events.push('put ' + name);
      assert.ok(isAbsolute(path));
      assert.equal(etag, live.get(name)?.etag ?? null);
      install(name, path);
    },
  };
  function add() {
    save('c1.json', assembly('c1'));
    save('index.json', index('a1', 'b1', 'c1'));
  }
  function addHub(id = 'a1') {
    const key = id + '/hubs/atlas.json';
    mkdirSync(join(dir, id, 'hubs'), { recursive: true });
    save(key, [signal]);
    const hub = { name: 'Atlas', collection: 'Test', url: hubBase + key, numTracks: 1 };
    save(id + '.json', { ...assembly(id), publicHubList: [hub] });
    return key;
  }
  const writes = () => events.filter(e => e.startsWith('put '));
  return { dir, save, add, addHub, live, events, writes, io };
}

test('unchanged catalog and preview require no writes', async t => {
  const { dir, save, writes, io } = catalog(t);
  assert.deepEqual(await publish(dir, io), { changed: [], total: 3 });
  save('a1.json', { ...assembly('a1'), name: 'Updated' });
  assert.deepEqual(await publish(dir, { read: io.read }), { changed: ['a1.json'], total: 3 });
  assert.deepEqual(writes(), []);
});

test('only the changed assembly is replaced using its current ETag', async t => {
  const { dir, save, writes, io } = catalog(t);
  save('b1.json', { ...assembly('b1'), name: 'Updated' });
  assert.deepEqual(await publish(dir, io), { changed: ['b1.json'], total: 3 });
  assert.deepEqual(writes(), ['put b1.json']);
  assert.deepEqual((await publish(dir, io)).changed, []);
});

test('create and verify new assembly before replacing and verifying the index', async t => {
  const { dir, add, events, io } = catalog(t);
  add();
  assert.deepEqual(await publish(dir, io), { changed: ['c1.json', 'index.json'], total: 4 });
  assert.deepEqual(events.slice(events.indexOf('put c1.json')), [
    'put c1.json', 'read c1.json', 'put index.json', 'read index.json',
  ]);
});

test('a concurrent change blocks the upload without advancing the index', async t => {
  const { dir, add, io } = catalog(t);
  add();
  const attempted = [];
  const put = async name => {
    attempted.push(name);
    throw new Error('Precondition failed');
  };
  await assert.rejects(publish(dir, { ...io, put }));
  assert.deepEqual(attempted, ['c1.json']);
});

test('failed public verification blocks the index and a retry reuses the upload', async t => {
  const { dir, add, live, writes, io } = catalog(t);
  add();
  const read = async (name, allowMissing) => {
    if (name === 'c1.json' && live.has(name)) return { ...live.get(name), body: Buffer.from('{}') };
    return io.read(name, allowMissing);
  };
  await assert.rejects(publish(dir, { ...io, read }));
  assert.deepEqual(writes(), ['put c1.json']);
  assert.deepEqual((await publish(dir, io)).changed, ['index.json']);
  assert.deepEqual(writes(), ['put c1.json', 'put index.json']);
});

test('a new hub is created and verified before its assembly and index', async t => {
  const { dir, add, addHub, events, writes, io } = catalog(t);
  add();
  const key = addHub('c1');
  const expected = { changed: [key, 'c1.json', 'index.json'], total: 5 };
  assert.deepEqual(await publish(dir, { read: io.read }), expected);
  assert.deepEqual(writes(), []);
  assert.deepEqual(await publish(dir, io), expected);
  assert.deepEqual(events.slice(events.indexOf('put ' + key)), [
    'put ' + key, 'read ' + key, 'put c1.json', 'read c1.json', 'put index.json', 'read index.json',
  ]);
});

test('a hub-only edit uses its live ETag and leaves the assembly and index unchanged', async t => {
  const { dir, addHub, save, io, live, events, writes } = catalog(t);
  const key = addHub();
  await publish(dir, io);
  events.length = 0;
  const before = live.get(key);
  save(key, [{ ...signal, name: 'Updated' }]);
  assert.deepEqual(await publish(dir, io), { changed: [key], total: 4 });
  assert.notEqual(live.get(key).etag, before.etag);
  assert.deepEqual((await publish(dir, io)).changed, []);
  assert.deepEqual(writes(), ['put ' + key]);
});

test('a failed hub readback stops publication and a retry reuses the matching file', async t => {
  const { dir, addHub, io, live, writes } = catalog(t);
  const key = addHub();
  const read = async (name, allowMissing) => {
    if (name === key && live.has(key)) return { ...live.get(key), body: Buffer.from('[]') };
    return io.read(name, allowMissing);
  };
  await assert.rejects(publish(dir, { ...io, read }), /Public verification failed/);
  assert.deepEqual(writes(), ['put ' + key]);
  assert.deepEqual((await publish(dir, io)).changed, ['a1.json']);
  assert.deepEqual(writes(), ['put ' + key, 'put a1.json']);
});

test('a conflicting unlisted hub blocks even earlier pending writes during preflight', async t => {
  const { dir, addHub, live, io, writes } = catalog(t);
  addHub('a1');
  const key = addHub('b1');
  live.set(key, { body: Buffer.from('[]'), etag: '"other"' });
  await assert.rejects(publish(dir, io), /Unlisted hub/);
  assert.deepEqual(writes(), []);
});

test('external hubs stay links and require no reads of their own', async t => {
  const { dir, save, io, events } = catalog(t);
  const external = { name: 'Other', collection: 'Test', url: 'https://example.org/atlas.json' };
  save('a1.json', { ...assembly('a1'), publicHubList: [external] });
  assert.deepEqual(await publish(dir, { read: io.read }), { changed: ['a1.json'], total: 3 });
  assert.deepEqual(events.sort(), ['read a1.json', 'read b1.json', 'read index.json']);
});

test('a missing live hub cannot be silently created again', async t => {
  const { dir, addHub, save, live, events, io, writes } = catalog(t);
  const key = addHub();
  await publish(dir, io);
  events.length = 0;
  live.delete(key);
  save('b1.json', { ...assembly('b1'), name: 'Updated' });
  await assert.rejects(publish(dir, io), /Unavailable|Missing live hub/);
  assert.deepEqual(writes(), []);
});

for (const path of ['b1/hubs/atlas.json', 'a1/hubs/../other.json', 'a1/hubs/a%2fb.json', 'a1/hubs/x/y.json']) {
  test('rejects a hub outside the assembly file naming rules — ' + path, async t => {
    const { dir, save, events, io } = catalog(t);
    save('a1.json', { ...assembly('a1'), publicHubList: [{ url: hubBase + path, numTracks: 1 }] });
    await assert.rejects(publish(dir, io), /Invalid or duplicate public hub/);
    assert.deepEqual(events, []);
  });
}

for (const path of ['a1', 'a1/hubs', 'a1/hubs/atlas.json']) {
  test('rejects a symbolic link even when the target has valid tracks — ' + path, async t => {
    const target = catalog(t);
    target.addHub();
    const { dir, addHub, events, io } = catalog(t);
    addHub();
    rmSync(join(dir, path), { recursive: true });
    symlinkSync(join(target.dir, path), join(dir, path));
    await assert.rejects(publish(dir, io));
    assert.deepEqual(events, []);
  });
}

for (const [reason, alter] of [
  ['unlisted hub', ({ save }) => save('a1/hubs/extra.json', [signal])],
  ['missing hub', ({ dir }, key) => rmSync(join(dir, key))],
  ['incorrect count', ({ save }, key) => save(key, [])],
  ['other assembly', ({ save }, key) => save(key, [{ ...signal, metadata: { genome: 'b1' } }])],
  ['automatic opening', ({ save }, key) => save(key, [{ ...signal, showOnHubLoad: true }])],
  ['temporary name index', ({ save }, key) => save(key, [{ ...signal, options: { searchIndex: 'https://example.org/names?expires=1' } }])],
  ['insecure Trix index', ({ save }, key) => save(key, [{ ...signal, options: { searchTrixIndex: 'http://example.org/genes.ixx' } }])],
  ['invalid URL type', ({ save }, key) => save(key, [{ ...signal, url: [signal.url] }])],
  ['malformed options', ({ save }, key) => save(key, [{ ...signal, options: [] }])],
  ['temporary index URL', ({ save }, key) => save(key, [{ ...signal, indexUrl: 'https://example.org/a.tbi?expires=1' }])],
]) {
  test('rejects invalid local hub before any network activity — ' + reason, async t => {
    const fixture = catalog(t);
    alter(fixture, fixture.addHub());
    await assert.rejects(publish(fixture.dir, fixture.io));
    assert.deepEqual(fixture.events, []);
  });
}

for (const [reason, alter] of [
  ['stale main', ({ io }) => { io.checkHead = async () => { throw new Error('Stale'); }; }],
  ['missing live assembly', ({ live }) => live.delete('b1.json')],
  ['missing local assembly', ({ dir }) => rmSync(join(dir, 'b1.json'))],
  ['dropped ID', ({ save, dir }) => {
    save('index.json', index('a1'));
    rmSync(join(dir, 'b1.json'));
  }],
  ['unsafe ID', ({ save }) => save('index.json', index('a1', 'b1', '../other'))],
  ['changed coordinates', ({ save }) => save('b1.json', assembly('b1', 123))],
  ['extra file', ({ save }) => save('extra.json', {})],
]) {
  test('rejects ' + reason + ' before any writes', async t => {
    const fixture = catalog(t);
    fixture.save('a1.json', { ...assembly('a1'), name: 'Updated' });
    alter(fixture);
    await assert.rejects(publish(fixture.dir, fixture.io));
    assert.deepEqual(fixture.writes(), []);
  });
}

test('AWS commands use the catalog prefix, metadata and a single write condition', () => {
  const base = [
    's3api', 'put-object', '--bucket', 'washu-track-host', '--key', 'public/eg3/genomes/hg38.json',
    '--region', 'us-east-1', '--body', '/build/hg38.json',
    '--content-type', 'application/json', '--cache-control', 'no-cache',
  ];
  const args = etag => putArguments('hg38.json', '/build/hg38.json', etag);
  assert.deepEqual(args(null), [...base, '--if-none-match', '*']);
  assert.deepEqual(args('"opaque"'), [...base, '--if-match', '"opaque"']);
});

const signals = 'mm9/collections/encode-signals.json';
const hic = 'mm9/collections/encode-hic.json';
const collection = (category, sample = 'Liver') => ({
  genome: 'mm9', category,
  rows: [[category === 'hic' ? 'ENCFF123ABC' : 'ENCFF456DEF', sample, 'Test', '', '1', '', 'Signal',
    category === 'hic' ? 'hic' : 'bigWig', 'Lab', 'ENCSR123ABC', '2020/12/31/12345678-abcd-1234-5678-abcdefabcdef']],
});

function encodeCatalog(t) {
  const fixture = catalog(t);
  const { dir, save, live } = fixture;
  const ids = new Set(['a1', 'b1', 'mm9']);
  save('index.json', index(...ids));
  save('mm9.json', assembly('mm9'));
  for (const key of ['index.json', 'mm9.json']) {
    live.set(key, { body: readFileSync(join(dir, key)), etag: '"initial"' });
  }
  const source = mkdtempSync(join(tmpdir(), 'eg3-source-'));
  t.after(() => rmSync(source, { recursive: true, force: true }));
  for (const id of ids) mkdirSync(join(source, id));
  mkdirSync(join(source, 'mm9', 'collections'));
  const input = (key, data) => writeFileSync(join(source, key + '.gz'), gzipSync(JSON.stringify(data)));
  input(hic, collection('hic'));
  input(signals, collection('signals'));
  return { ...fixture, source, input, build: () => buildHubFiles(source, dir, ids) };
}

test('collections stay portable in the build and use conditional gzip uploads without index edits', async t => {
  const { dir, io, input, build, writes } = encodeCatalog(t);
  assert.deepEqual(build(), { hubs: 0, collections: 2 });
  assert.deepEqual(JSON.parse(readFileSync(join(dir, signals))), collection('signals'));
  const args = putArguments(signals, '/tmp/body.gz', null);
  assert.equal(args[args.indexOf('--key') + 1], 'public/eg3/genomes/' + signals);
  assert.deepEqual(args.slice(-4), ['--content-encoding', 'gzip', '--if-none-match', '*']);
  assert.ok(!putArguments('hg38/hubs/atlas.json', 'atlas.json', null).includes('--content-encoding'));
  const expected = { changed: [signals, hic], total: 6 };
  assert.deepEqual(await publish(dir, { read: io.read }), expected);
  assert.deepEqual(writes(), []);
  assert.deepEqual(await publish(dir, io), expected);
  assert.deepEqual((await publish(dir, io)).changed, []);
  input(signals, collection('signals', 'Kidney'));
  build();
  assert.deepEqual((await publish(dir, io)).changed, [signals]);
  assert.deepEqual(writes(), ['put ' + signals, 'put ' + hic, 'put ' + signals]);
});

test('a conflicting collection prevents all writes, including earlier pending changes', async t => {
  const { dir, io, live, build, writes } = encodeCatalog(t);
  build();
  live.set(hic, { body: Buffer.from('{}'), etag: '"other"' });
  await assert.rejects(publish(dir, io), /Invalid collection/);
  assert.deepEqual(writes(), []);
});

test('a collection readback mismatch stops publication and a retry reuses verified bytes', async t => {
  const { dir, io, live, build, writes } = encodeCatalog(t);
  build();
  const read = async (key, missing) => key === signals && live.has(key) ?
    { body: Buffer.from('{}') } : io.read(key, missing);
  await assert.rejects(publish(dir, { ...io, read }), /Public verification failed/);
  assert.deepEqual(writes(), ['put ' + signals]);
  assert.deepEqual((await publish(dir, io)).changed, [hic]);
});

for (const [reason, alter] of [
  ['wrong assembly', data => { data.genome = 'mm10'; }],
  ['wrong category', data => { data.category = 'chip'; }],
  ['empty rows', data => { data.rows = []; }],
  ['extra column', data => data.rows[0].push('unexpected')],
  ['oversized field', data => { data.rows[0][1] = 'a'.repeat(1025); }],
  ['invalid date', data => { data.rows[0][10] = '2021/02/29' + data.rows[0][10].slice(10); }],
  ['untrimmed field', data => { data.rows[0][1] = ' Liver'; }],
  ['invalid accession', data => { data.rows[0][0] = '../ENCFF123ABC'; }],
  ['duplicate accession across files', data => { data.rows[0][0] = collection('hic').rows[0][0]; }],
  ['incorrect format', data => { data.rows[0][7] = 'bigBed'; }],
  ['path traversal', data => { data.rows[0][10] += '/../file'; }],
]) {
  test('rejects invalid ENCODE source and artifact before network access — ' + reason, async t => {
    const { dir, input, build, io, events, save } = encodeCatalog(t);
    const data = collection('signals');
    alter(data);
    input(signals, data);
    assert.throws(build, /Invalid/);
    input(signals, collection('signals'));
    build();
    save(signals, data);
    await assert.rejects(publish(dir, io), /Invalid/);
    assert.deepEqual(events, []);
  });
}

test('collection folders accept only regular files for the specified assembly and category', async t => {
  const { dir, input, build, io, source, events, save } = encodeCatalog(t);
  const extra = 'mm9/collections/encode-chip.json';
  input(extra, collection('chip'));
  assert.throws(build, /Unexpected collection source/);
  rmSync(join(source, extra + '.gz'));
  build();
  save(extra, collection('chip'));
  await assert.rejects(publish(dir, io), /Unexpected catalog file/);
  rmSync(join(dir, extra));
  rmSync(join(dir, signals));
  await assert.rejects(publish(dir, io), /Missing catalog file/);
  symlinkSync(join(dir, hic), join(dir, signals));
  await assert.rejects(publish(dir, io), /Unexpected catalog file/);
  rmSync(join(source, signals + '.gz'));
  symlinkSync(join(source, hic + '.gz'), join(source, signals + '.gz'));
  assert.throws(build, /Unexpected collection source/);
  assert.deepEqual(events, []);
});
