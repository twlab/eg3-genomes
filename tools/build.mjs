#!/usr/bin/env node
// Offline build. The only deployable files are the JSON files in genomes/.
import { buildHubFiles } from './track-hubs.mjs';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const output = join(root, 'genomes');
const source = join(root, 'source');
const tool = join(root, 'tools', 'genomehub.cjs');
const run = (...args) => execFileSync(process.execPath, [tool, ...args], { encoding: 'utf8' });
const read = path => JSON.parse(readFileSync(path, 'utf8'));

function publishedIds() {
  const index = read(join(output, 'index.json'));
  return new Set(index.hubs.flatMap(hub => hub.species.flatMap(s => s.assemblies)));
}

function build() {
  const [, , base, ...extra] = process.argv;
  if (extra.length) throw new Error('Usage: node tools/build.mjs [previous-source-directory]');
  // In CI, start from the base revision so the publisher also checks chromosome
  // names, lengths and order against the prior version of each public ID.
  if (base) {
    if (existsSync(output)) throw new Error('Comparison needs a clean checkout without genomes/.');
    run('build', resolve(base), output);
  }
  const before = existsSync(join(output, 'index.json')) ? publishedIds() : new Set();
  console.log(run('check', source).trim());
  const registry = read(join(source, 'index.json'));
  const listed = new Set(registry.hubs.flatMap(h =>
    read(join(source, 'hubs', h + '.json')).species.flatMap(s => s.assemblies)));
  for (const id of before) {
    if (!listed.has(id)) throw new Error('Removing ' + id + ' would break existing links and sessions.');
  }
  for (const item of readdirSync(join(source, 'assemblies'), { withFileTypes: true })) {
    if (item.isDirectory() && !listed.has(item.name)) {
      throw new Error('Assembly missing from the hubs: ' + item.name);
    }
  }
  const report = run('build', source, output);
  console.log(report.trim());
  console.log(run('verify', output).trim());
  const ids = publishedIds();
  const files = new Set([...ids].map(id => id + '.json').concat('index.json'));
  const { hubs, collections } = buildHubFiles(join(source, 'assemblies'), output, ids);
  const extras = hubs + ' public track hubs and ' + collections + ' ENCODE collections.';
  console.log('Validated ' + extras);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const changes = report.split('\n').filter(name => files.has(name));
    const summary = [
      '## GenomeHub catalog',
      '',
      listed.size + ' assemblies in ' + registry.hubs.length + ' hubs. ' + extras,
      base ? changes.length + (changes.length === 1 ? ' catalog file' : ' catalog files') +
        ' changed against the previous catalog (excludes track hubs and collections).' : 'Full build.',
      '',
      ...changes.map(name => '- `' + name + '`'),
      '',
      'This is the build report. Only a successful S3 publication report confirms the live catalog.',
    ];
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n');
  }
}

try {
  build();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
