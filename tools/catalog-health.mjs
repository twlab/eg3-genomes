#!/usr/bin/env node
// Public reads are opt-in. Nothing under genomes/ is changed by this tool.
import { appendFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inventory } from './health-inventory.mjs';
import { approved, monitor } from './health-probe.mjs';
import { summary } from './health-report.mjs';

const root = resolve(import.meta.dirname, '..');
const [, , mode = '--plan', ...extra] = process.argv;
if (extra.length || !['--plan', '--check'].includes(mode)) {
  throw new Error('Usage: node tools/catalog-health.mjs [--plan | --check]');
}

// Rotate on Mondays UTC, independent of the runner's local timezone.
const week = Math.floor((Date.now() - Date.UTC(1970, 0, 5)) / 604800000);
const { coverage, targets } = inventory(resolve(root, 'genomes'), week);
if (mode === '--plan') {
  console.table(coverage);
  const allowed = targets.filter(t => approved(t.url)).length;
  console.log(allowed + ' of ' + targets.length + ' selected resources eligible. No requests sent.');
} else {
  const results = await monitor(targets);
  const report = { generatedAt: new Date().toISOString(), week, coverage, results };
  writeFileSync(resolve(root, 'catalog-health.json'), JSON.stringify(report, null, 2) + '\n');
  const markdown = summary(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
    const issues = results.filter(r => r.status !== 'ok').length;
    if (issues) console.log('::warning::Review the catalog findings in the run summary (' + issues + ').');
  } else {
    console.log(markdown);
  }
}
