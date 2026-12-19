import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import test from 'node:test';
import { publish, putArguments } from './publish.mjs';

const index = (...assemblies) => ({
  schemaVersion: 2,
  defaultHubId: 'default',
  hubs: [{ id: 'default', label: 'Tree', species: [{ name: 'Test', assemblies }] }],
});
const assembly = (id, length = 99) => ({ id, chromosomes: [{ name: 'chr1', length }] });

function catalog(t) {
  const dir = mkdtempSync(join(tmpdir(), 'eg3-publish-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const live = new Map();
  const events = [];
  const save = (name, json) => writeFileSync(join(dir, name), JSON.stringify(json));
  let version = 0;
  function install(name, path) {
    const etag = '"' + (++version) + '"';
    live.set(name, { body: readFileSync(path), etag });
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
  const writes = () => events.filter(e => e.startsWith('put '));
  return { dir, save, add, live, events, writes, io };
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
