import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { hubReferences, isCollection } from './track-hubs.mjs';

const base = 'https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/';
const read = path => JSON.parse(readFileSync(path, 'utf8'));

// Keep these in step with EG3's fetchTypeMap, BamSource and geneSearch/sources.
const tabix = new Set([
  'bed', 'bedcolor', 'hammock', 'pairwise', 'snv', 'snv2', 'omero4dn', 'omeroidr',
  'bedgraph', 'qbed', 'dbedgraph', 'modbed', 'refbed', 'matplot', 'categorical',
  'longrange', 'longrangecolor', 'methylc', 'genomealign', 'vcf',
]);

export function trackFiles(track) {
  const type = (track.type || track.filetype).toLowerCase();
  const { url, indexUrl, options = {} } = track;
  if (!url || track.fileObj) return []; // Ruler and service-backed annotations have no file.
  const unindexed = track.isText || (type === 'bed' && options.unindexedBed && !indexUrl &&
    url.startsWith('https://4dn-open-data-public.s3.amazonaws.com/'));
  const files = [{ url, kind: 'track', range: !unindexed }];
  if (unindexed) return files;
  if (indexUrl || tabix.has(type) || type === 'bam') {
    files.push({ url: indexUrl || url + (type === 'bam' ? '.bai' : '.tbi'), kind: 'coordinate index' });
  }
  if (type === 'refbed' && options.searchIndex) {
    files.push({ url: options.searchIndex, kind: 'name index' });
  }
  if (type === 'biggenepred' && options.searchTrix) {
    const ix = options.searchTrix;
    files.push({ url: ix, kind: 'Trix data', range: true });
    const index = options.searchTrixIndex || (/\.ix$/.test(ix) && !/[?#]/.test(ix) ? ix + 'x' : null);
    files.push({ url: index, kind: 'Trix index' });
  }
  return files;
}

function walk(value, source, visit) {
  if (Array.isArray(value)) {
    for (const child of value) walk(child, source, visit);
  } else if (value && typeof value === 'object') {
    if (value.type || value.filetype) visit(value, source + ' / ' + (value.name || value.label));
    else for (const [key, child] of Object.entries(value)) walk(child, source + ' / ' + key, visit);
  }
}

// Use the validated build for local track definitions. Remote hub URLs are
// checked as documents only. Their responses never supply request targets.
export function inventory(directory, week) {
  const resources = new Map();
  const coverage = new Map();
  function count(group, selected, total) {
    const row = coverage.get(group) ?? { group, selected: 0, total: 0 };
    row.selected += selected;
    row.total += total;
    coverage.set(group, row);
  }
  function add(file, source, group, selected = true) {
    const key = file.url || source;
    const old = resources.get(key);
    if (old) {
      // Two distinct tracks can share an explicit index. Include it whenever
      // either data file is in this week's sample.
      if (selected && !old.selected) {
        old.selected = true;
        count(old.group, 1, 0);
      }
      if (file.range) old.range = true;
      if (!old.sources.includes(source)) old.sources.push(source);
      return;
    }
    resources.set(key, { ...file, sources: [source], group, selected });
    count(group, Number(selected), 1);
  }
  const registry = read(join(directory, 'index.json'));
  add({ url: base + 'index.json', kind: 'catalog' }, 'GenomeHub index', 'Catalog');
  const ids = new Set(registry.hubs.flatMap(h => h.species.flatMap(s => s.assemblies)));
  const hubs = new Map();
  for (const id of ids) {
    const key = id + '.json';
    const assembly = read(join(directory, key));
    add({ url: base + key, kind: 'assembly' }, id, 'Catalog');
    if (assembly.twoBitURL) add({ url: assembly.twoBitURL, kind: 'sequence', range: true }, id, 'Sequences');
    for (const field of ['defaultTracks', 'annotationTracks']) {
      walk(assembly[field], id + ' / ' + field, (track, source) => {
        for (const file of trackFiles(track)) add(file, source, file.kind === 'track' ? 'Tracks' : 'Indexes');
      });
    }
    for (const hub of assembly.publicHubList ?? []) {
      add({ url: hub.url, kind: 'hub' }, id + ' / ' + hub.name, 'Public hubs');
    }
    for (const path of hubReferences(assembly).keys()) hubs.set(path, read(join(directory, path)));
  }

  // Match the directories EG3 reads on demand, without crawling their contents.
  const directoryLink = (url, label) => add({ url, kind: 'directory' }, label, 'Collections');
  directoryLink('https://api.genome.ucsc.edu/list/publicHubs', 'UCSC public hubs');
  directoryLink('https://hgdownload.soe.ucsc.edu/hubs/UCSC_GI.assemblyHubList.txt', 'GenArk');
  directoryLink('https://epigenome.humanpangenome.org/data/tracks.tsv', 'HPRC epigenome');
  for (const assembly of ['GRCh38', 'GRCm38', 'GRCz11', 'dm6', 'galGal5']) {
    directoryLink('https://raw.githubusercontent.com/igvteam/igv-data/main/data/4dn/4dn_' +
      assembly + '_tracks.txt', '4DN / ' + assembly);
  }

  // Rotate by data URL, keeping inferred indexes with their parent track.
  const tracks = new Map();
  for (const [path, definitions] of hubs) {
    walk(definitions, path, (track, source) => {
      if (!tracks.has(track.url)) tracks.set(track.url, []);
      tracks.get(track.url).push({ track, source });
    });
  }
  [...tracks.keys()].sort().forEach((url, i) => {
    for (const { track, source } of tracks.get(url)) {
      for (const file of trackFiles(track)) add(file, source, 'Hub sample', i % 8 === week % 8);
    }
  });

  // The build has checked every row and accession. Select two per table for the network check.
  const collections = readdirSync(directory, { recursive: true })
    .map(path => path.replaceAll('\\', '/')).filter(isCollection).sort();
  for (const path of collections) {
    directoryLink(base + path, path);
    const { rows } = read(join(directory, path));
    const n = Math.min(2, rows.length);
    count('ENCODE sample', 0, rows.length - n);
    for (let i = 0; i < n; i++) {
      const row = rows[(week * n + i) % rows.length];
      const url = 'https://encode-public.s3.amazonaws.com/' + row[10] + '/' + row[0] + '.' + row[7];
      add({ url, kind: 'track', range: true }, path + ' / ' + row[0], 'ENCODE sample');
    }
  }
  return { coverage: [...coverage.values()], targets: [...resources.values()].filter(r => r.selected) };
}
