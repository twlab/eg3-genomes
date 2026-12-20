import assert from 'node:assert/strict';
import test from 'node:test';
import { auditAssembly, auditCatalog, report, table } from './annotation-audit.mjs';

const assembly = (annotationTracks, defaultTracks = []) => ({ id: 'a1', annotationTracks, defaultTracks });
const api = { name: 'refGene', filetype: 'geneAnnotation' };
const url = 'https://example.org/annotation.gz';
const ref = { name: 'v3', type: 'refBed', url };
const indexed = { ...ref, options: { searchIndex: url + '.names.tsv.gz' } };

test('walks nested menus, preserves index order and counts a default collection once', () => {
  const other = { name: 'earlier', type: 'geneannotation' };
  const model = { type: 'bigGenePred', url: url + '.bb', name: 'Model',
    options: { searchTrix: url + '.ix' } };
  const row = auditAssembly(assembly({ Genes: { Releases: [[api, indexed], [other, model]] } },
    [api, { ...indexed, indexUrl: url + '.tbi' }, model]));
  assert.equal(row.search, 'Mixed');
  assert.deepEqual(row.references, ['refGene', 'earlier']);
  assert.deepEqual(row.defaultReferences, ['refGene']);
  assert.equal(row.fileIndexes, 2);
  assert.equal(row.firstIndex, 'v3');
  assert.deepEqual(row.notes, []);
});

test('does not assume every visible file is searchable or a default is preloaded', () => {
  assert.equal(auditAssembly(assembly({}, [ref])).search, 'Display only');
  assert.equal(auditAssembly(assembly({ Genes: [] })).search, 'No gene track');
  const row = auditAssembly(assembly({}, [indexed]));
  assert.equal(row.search, 'File only');
  assert.equal(row.firstIndex, '');
  assert.equal(row.notes.length, 2);
  const model = { ...ref, type: 'biggenepred', options: { searchTrix: url + '.ix?v=2' } };
  assert.equal(auditAssembly(assembly([model])).fileIndexes, 0);
  model.options.searchTrixIndex = url + '.ixx?v=2';
  assert.equal(auditAssembly(assembly([model])).fileIndexes, 1);
});

test('keeps foreign targets out of search and never treats nested track metadata as a track', () => {
  const foreign = { ...indexed, metadata: { genome: 'a2' } };
  const api2 = { ...api, apiConfig: { genome: 'a3' } };
  const row = auditAssembly(assembly([foreign, api2, { type: 'ruler', options: indexed }]));
  assert.equal(row.search, 'Display only');
  assert.equal(row.notes.length, 2);
  assert.equal(auditAssembly(assembly([foreign, api])).search, 'Reference only');
  assert.equal(auditAssembly(assembly([], [api])).search, 'Reference only');
});

test('accepts the historical service ID only for the Chlamydomonas reference track', () => {
  const legacy = { ...api, apiConfig: { genome: 'Creinhardtii506' } };
  const model = assembly([indexed, legacy], [indexed]);
  const row = auditAssembly({ ...model, id: 'Creinhardtii5.6' });
  assert.equal(row.search, 'Mixed');
  assert.deepEqual(row.notes, []);
  assert.equal(auditAssembly(model).search, 'File only');
  const foreign = { ...indexed, genome: 'Creinhardtii506' };
  assert.equal(auditAssembly({ ...assembly([foreign, legacy]), id: 'Creinhardtii5.6' }).search, 'Reference only');
});

test('detects mismatched names and URLs, counts repeated memberships only once', () => {
  const index = { hubs: ['first', 'second'].map(id => ({ id, species: [{ assemblies: ['a1'] }] })) };
  const rows = auditCatalog(index, () => assembly([ref], [
    { ...ref, url: url + '.2' }, { ...ref, name: '=other\tlabel' },
  ]));
  assert.deepEqual(rows[0].hubs, ['first', 'second']);
  assert.equal(rows[0].files, 2);
  assert.equal(rows[0].notes.length, 2);
  assert.match(report(rows), /Total \| 1/);
  const [header, line] = table(rows).split('\n');
  assert.equal(header.split('\t').length, line.split('\t').length);
  assert.throws(() => auditCatalog(index, () => ({ id: 'wrong' })));
});

test('flags possible TBI overflow only for refBed on assemblies with long chromosomes', () => {
  const long = { ...assembly([ref]), chromosomes: [{ name: 'chr1', length: 2 ** 29 + 1 }] };
  assert.deepEqual(auditAssembly(long).notes, ['Check TBI coverage on long chromosomes']);
  for (const track of [{ ...ref, indexUrl: url + '.csi?rev=1' }, { ...ref, type: 'biggenepred' }]) {
    assert.deepEqual(auditAssembly({ ...long, annotationTracks: [track] }).notes, []);
  }
});
