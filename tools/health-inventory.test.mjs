import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { inventory, trackFiles } from './health-inventory.mjs';

const url = 'https://vizhub.wustl.edu/genes.gz';
const files = track => trackFiles({ url, ...track }).map(f => [f.url, !!f.range]);

test('matches filetype, supplied indexes, display-only files, and service tracks', () => {
  assert.deepEqual(files({ filetype: 'RefBed' }), [[url, true], [url + '.tbi', false]]);
  assert.deepEqual(files({ type: 'refbed', indexUrl: 'a.csi', options: { searchIndex: 'names.gz' } }),
    [[url, true], ['a.csi', false], ['names.gz', false]]);
  assert.deepEqual(files({ type: 'bam' }), [[url, true], [url + '.bai', false]]);
  assert.deepEqual(files({ type: 'bed', isText: true }), [[url, false]]);
  assert.deepEqual(files({ type: 'repeatmasker' }), [[url, true]]);
  assert.deepEqual(trackFiles({ type: 'geneannotation' }), []);
});

test('only the Trix data file requires byte ranges, and an explicit directory wins', () => {
  const trix = options => files({ type: 'bigGenePred', options });
  assert.deepEqual(trix({}), [[url, true]]);
  assert.deepEqual(trix({ searchTrix: 'a.ix' }), [[url, true], ['a.ix', true], ['a.ixx', false]]);
  assert.deepEqual(trix({ searchTrix: 'a', searchTrixIndex: 'b' }), [[url, true], ['a', true], ['b', false]]);
  assert.deepEqual(trix({ searchTrix: 'a' }).at(-1), [null, false]);
});

test('deduplicates nested menus, keeps provenance and rotates hub tracks with their indexes', t => {
  const root = mkdtempSync(join(tmpdir(), 'eg3-health-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function save(path, data) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(data));
  }
  const hub = 'hg38/hubs/local.json';
  const hubUrl = 'https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/' + hub;
  const track = { name: 'Genes', type: 'refbed', url };
  save('index.json', { hubs: [{ species: [{ assemblies: ['hg38', 'hg38'] }] }] });
  save('hg38.json', {
    id: 'hg38', defaultTracks: [track], annotationTracks: { Genes: { Older: [track] } },
    publicHubList: [{ name: 'Local', url: hubUrl, numTracks: 8 }, { name: 'Remote', url: url + '.hub' }],
  });
  save(hub, Array.from({ length: 8 }, (_, i) => ({ name: 'T' + i, type: 'bam', url: url + i })));
  save('hg38/collections/encode-chip.json', {
    rows: Array.from({ length: 4 }, (_, i) => ({ 0: 'ACC' + i, 7: 'bigWig', 10: 'folder' })),
  });
  const seen = new Set();
  const encode = new Set();
  for (let week = 0; week < 8; week++) {
    const { targets, coverage } = inventory(root, week);
    assert.equal(targets.filter(r => r.kind === 'hub').length, 2);
    assert.equal(new Set(targets.map(r => r.url)).size, targets.length);
    assert.deepEqual(targets.find(r => r.url === url).sources,
      ['hg38 / defaultTracks / Genes', 'hg38 / annotationTracks / Genes / Older / Genes']);
    assert.deepEqual(coverage.find(r => r.group === 'Hub sample'), { group: 'Hub sample', total: 16, selected: 2 });
    const index = targets.find(r => r.url.endsWith('.bai'));
    seen.add(index.url);
    assert.ok(targets.some(r => r.url + '.bai' === index.url));
    const picks = targets.filter(r => r.url.startsWith('https://encode-public.s3.amazonaws.com/folder/ACC'));
    assert.equal(picks.length, 2);
    picks.forEach(r => encode.add(r.url));
  }
  assert.equal(seen.size, 8);
  assert.equal(encode.size, 4);

  const indexUrl = url + '.shared.bai';
  save(hub, Array.from({ length: 8 }, (_, i) => ({ name: 'T' + i, type: 'bam', url: url + i, indexUrl })));
  const { targets, coverage } = inventory(root, 2);
  assert.equal(targets.find(r => r.url === indexUrl).sources.length, 8);
  assert.deepEqual(coverage.find(r => r.group === 'Hub sample'), { group: 'Hub sample', total: 9, selected: 2 });
});
