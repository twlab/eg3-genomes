#!/usr/bin/env node
// Read the validated catalog only. Never contact an API or mix report files
// into genomes/, which is the complete set of public deployment artifacts.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function entries(value) {
  if (!value || typeof value !== 'object') return [];
  if ('type' in value || 'filetype' in value) return [value];
  return Object.values(value).flatMap(entries);
}

// Match EG3's geneSearch/sources.ts. The catalog validator already checks
// URL syntax. A configured index does not prove the remote file works.
function nameIndex(track, type) {
  const { searchIndex, searchTrix, searchTrixIndex } = track.options ?? {};
  if (!track.url || track.isText || track.fileObj) return;
  if (type === 'refbed') return searchIndex;
  if (searchTrix && (searchTrixIndex || (/\.ix$/.test(searchTrix) && !/[?#]/.test(searchTrix)))) {
    return searchTrix;
  }
}

export function auditAssembly({ id, annotationTracks, defaultTracks, chromosomes = [] }) {
  const longContigs = chromosomes.some(c => c.length > 2 ** 29);
  const references = new Set();
  const defaultReferences = new Set();
  const files = new Set();
  const indexed = new Set();
  const menuIndexes = new Set();
  const defaultFiles = new Set();
  const notes = new Set();
  const identities = new Map();
  const urls = new Map();
  let hasReference = false;
  let firstIndex = '';
  let menuGenes = 0;

  for (const [menu, tracks] of [[true, entries(annotationTracks)], [false, defaultTracks]]) {
    for (const track of tracks) {
      const type = (track.type || track.filetype).toLowerCase();
      if (!['geneannotation', 'refbed', 'biggenepred'].includes(type)) continue;
      const { name, url } = track;
      if (menu) menuGenes++;
      const genome = track.metadata?.genome || track.genome;
      const target = type === 'geneannotation' && track.apiConfig?.genome;
      // Chlamydomonas has a historical service ID distinct from its catalog ID.
      const serviceAlias = id === 'Creinhardtii5.6' && target === 'Creinhardtii506';
      const matches = (!genome || genome === id) && (!target || target === id || serviceAlias);
      if (!matches) notes.add(name + ' names another assembly (' + (target || genome) + ')');
      if (type === 'geneannotation') {
        references.add(name);
        if (!menu) defaultReferences.add(name);
        if (matches) hasReference = true;
        continue;
      }
      if (longContigs && type === 'refbed' && !/\.csi$/i.test((track.indexUrl || '').split(/[?#]/)[0])) {
        notes.add('Check TBI coverage on long chromosomes');
      }
      files.add(url);
      if (!menu) defaultFiles.add(name);
      const key = JSON.stringify([type, name]);
      if (identities.has(key) && identities.get(key) !== url) notes.add(name + ' has different file URLs');
      if (urls.has(url) && urls.get(url) !== name) notes.add(name + ' shares a file with ' + urls.get(url));
      identities.set(key, url);
      urls.set(url, name);
      const names = nameIndex(track, type);
      if (!matches || !names) continue;
      const coordinate = type === 'refbed' ? track.indexUrl || url + '.tbi'
        : track.options.searchTrixIndex ?? names + 'x';
      const indexKey = JSON.stringify([type, url, coordinate, names]);
      indexed.add(indexKey);
      if (menu) {
        menuIndexes.add(indexKey);
        if (!firstIndex) firstIndex = name;
      }
    }
  }

  if (!menuGenes && (references.size || files.size)) notes.add('Gene tracks only in defaults');
  if (indexed.size > menuIndexes.size) notes.add('A file search depends on a visible default');
  const search = hasReference ? (indexed.size ? 'Mixed' : 'Reference only')
    : indexed.size ? 'File only' : files.size || references.size ? 'Display only' : 'No gene track';
  return {
    id, search, references: [...references], defaultReferences: [...defaultReferences],
    files: files.size, defaultFiles: [...defaultFiles], fileIndexes: indexed.size,
    firstIndex, notes: [...notes],
  };
}

export function auditCatalog(index, readAssembly) {
  const members = new Map();
  for (const hub of index.hubs) {
    for (const species of hub.species) {
      for (const id of species.assemblies) {
        if (!members.has(id)) members.set(id, new Set());
        members.get(id).add(hub.id);
      }
    }
  }
  return [...members].map(([id, hubs]) => {
    const assembly = readAssembly(id);
    if (assembly.id !== id) throw new Error('Unexpected assembly for ' + id);
    return { ...auditAssembly(assembly), hubs: [...hubs] };
  });
}

export function report(rows) {
  const count = test => rows.filter(test).length;
  const sum = field => rows.reduce((n, row) => n + row[field].length, 0);
  const groups = ['Reference only', 'Mixed', 'File only', 'Display only', 'No gene track'];
  return [
    '## Gene annotations',
    '',
    '| Gene search at startup | Assemblies |',
    '| --- | ---: |',
    ...groups.map(group => '| ' + group + ' | ' + count(row => row.search === group) + ' |'),
    '| Total | ' + rows.length + ' |',
    '',
    sum('references') + ' reference collections across ' + count(r => r.references.length) +
      ' assemblies. ' + sum('defaultReferences') + ' open by default across ' +
      count(r => r.defaultReferences.length) + ' assemblies.',
    '',
    'This checks configured sources only. Run `node tools/annotation-audit.mjs --tsv` for details.',
  ].join('\n');
}

export function table(rows) {
  const columns = ['id', 'hubs', 'search', 'references', 'defaultReferences', 'files',
    'defaultFiles', 'fileIndexes', 'firstIndex', 'notes'];
  function cell(value) {
    const text = Array.isArray(value) ? value.join('; ') : String(value);
    return text.replace(/[\r\n\t]/g, ' ').replace(/^(?=\s*[=+@-])/, "'");
  }
  return [columns.join('\t'), ...rows.map(row => columns.map(key => cell(row[key])).join('\t'))].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [flag, ...extra] = process.argv.slice(2);
  if (extra.length || (flag && flag !== '--tsv')) throw new Error('Usage: node tools/annotation-audit.mjs [--tsv]');
  const root = resolve(import.meta.dirname, '..', 'genomes');
  const read = id => {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(id)) throw new Error('Invalid assembly ID');
    return JSON.parse(readFileSync(join(root, id + '.json'), 'utf8'));
  };
  const rows = auditCatalog(read('index'), read);
  console.log(flag ? table(rows) : report(rows));
}
