// Keep untrusted catalog labels out of Markdown links and table structure.
// Only the hostname of a resource or browser origin belongs in the summary.
function cell(value) {
  const text = String(value).replace(/(?:https?:)?\/\/\S+/gi, '[URL]')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').replace(/[`|\\]/g, ' ').trim();
  return '`' + (text.length > 96 ? text.slice(0, 95) + '…' : text || '—') + '`';
}

function problems(results) {
  const groups = new Map();
  const order = ['error', 'warning', 'skipped', 'deferred'];
  for (const row of results) {
    if (row.status === 'ok') continue;
    const host = URL.parse(row.url)?.hostname;
    const origin = URL.parse(row.origin)?.hostname;
    const key = JSON.stringify([row.status, host, row.reason, origin]);
    if (!groups.has(key)) groups.set(key, { row, host, origin, count: 0 });
    groups.get(key).count++;
  }
  return [...groups.values()].sort((a, b) =>
    order.indexOf(a.row.status) - order.indexOf(b.row.status) || b.count - a.count);
}

export function summary({ generatedAt, week, coverage, results }) {
  const count = status => results.filter(r => r.status === status).length;
  const total = status => {
    const n = count(status);
    return n + ' ' + status + (n === 1 ? '' : 's');
  };
  const lines = [
    '## Public catalog health',
    '',
    cell(generatedAt) + ' · hub rotation ' + (week % 8 + 1) + ' of 8',
    '',
    '| Resources | Selected | Available |',
    '| --- | ---: | ---: |',
    ...coverage.slice(0, 20).map(c => '| ' + cell(c.group) + ' | ' + c.selected + ' | ' + c.total + ' |'),
    '',
    count('ok') + ' passed · ' + total('error') + ' · ' + total('warning') + ' · ' +
      count('skipped') + ' skipped · ' + count('deferred') + ' deferred',
    '',
    'A pass requires both Browser origins. Download `catalog-health.json` for each result and its sources.',
  ];
  if (coverage.length > 20) lines.push('', 'Only the first 20 resource groups appear above.');
  const issues = problems(results);
  if (issues.length) {
    lines.push('', '### First detected problems by host', '',
      '| Status | Host | Reason | Browser origin | Count | Example resource |',
      '| --- | --- | --- | --- | ---: | --- |');
    for (const { row, host, origin, count } of issues.slice(0, 20)) {
      lines.push('| ' + [row.status, cell(host || '—'), cell(row.reason), cell(origin || '—'), count,
        cell(row.kind) + ' ' + cell(row.sources[0] || '—')].join(' | ') + ' |');
    }
    if (issues.length > 20) lines.push('', (issues.length - 20) + ' more groups in the JSON report.');
    lines.push('', 'Verify the file and its index before editing a catalog entry. For browser access errors, ' +
      'check the host’s allowed origins and byte ranges. Retry temporary failures and deferred checks later.');
  }
  return lines.join('\n') + '\n';
}
