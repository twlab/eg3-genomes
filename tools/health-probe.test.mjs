import assert from 'node:assert/strict';
import test from 'node:test';
import { approved, classify, monitor } from './health-probe.mjs';

const host = 'https://vizhub.wustl.edu/';
const target = { url: host + 'file.gz', range: true, kind: 'track', sources: ['hg38'] };
const targets = n => Array.from({ length: n }, (_, i) => ({ ...target, url: target.url + i }));
const origin = 'https://epigenomegateway.wustl.edu';
const cors = 'access-control-allow-origin';
const pause = async () => {};
const ok = {
  http: 206, prefix: Buffer.alloc(64),
  headers: { 'content-range': 'bytes 0-63/1234', [cors]: '*' },
};
const check = (response, range = true) => classify({ ...ok, ...response }, origin, range);

test('distinguishes byte-addressed files from whole-file readers and rejects bad content ranges', () => {
  assert.equal(check({}).status, 'ok');
  assert.equal(check({ http: 200 }, false).status, 'ok');
  assert.equal(check({ http: 200 }).reason, 'Range ignored');
  assert.equal(check({ headers: { ...ok.headers, 'content-encoding': 'gzip' } }).reason, 'Encoded byte range');
  for (const value of [undefined, 'bytes 1-64/100', 'bytes 0-63/20', 'bytes 0-9/20']) {
    assert.equal(check({ headers: { [cors]: origin, 'content-range': value } }).reason, 'Invalid byte range');
  }
  assert.equal(check({ prefix: Buffer.alloc(8) }).reason, 'Invalid byte range');
  assert.equal(check({ prefix: Buffer.alloc(8), headers: { [cors]: origin, 'content-range': 'bytes 0-7/8' } }).status, 'ok');
});

test('separates access, CORS, missing indexes, landing pages and transient failures', () => {
  assert.equal(check({ headers: { ...ok.headers, [cors]: 'https://another.org' } }).reason, 'CORS');
  assert.equal(check({ headers: { ...ok.headers, [cors]: undefined } }).reason, 'CORS');
  assert.equal(check({ http: 404 }).reason, 'HTTP 404');
  assert.equal(check({ http: 403 }).reason, 'HTTP 403');
  assert.equal(check({ http: 503 }).status, 'warning');
  assert.equal(check({ prefix: Buffer.from('\n<!DOCTYPE HTML>') }).reason, 'Unexpected web page');
  assert.equal(check({ prefix: Buffer.alloc(0) }).reason, 'Empty response');
});

test('tests both Browser origins and identifies a mirror-only problem', async () => {
  const read = async () => ({ ...ok, headers: { ...ok.headers, [cors]: origin } });
  const [row] = await monitor([target], { read, pause });
  assert.equal(row.status, 'error');
  assert.equal(row.reason, 'CORS');
  assert.equal(row.origin, 'https://epigenomegateway.org');
  assert.deepEqual(row.checks.map(c => c.status), ['ok', 'error']);
});

test('rejects credentials, unknown hosts and private or non-HTTPS URLs without requesting or recording them', async () => {
  const unsafe = [host + 'foo?secret', host + 'foo#secret', 'https://secret@vizhub.wustl.edu/',
    'http://vizhub.wustl.edu/', 'https://127.0.0.1/', 'https://vizhub.wustl.edu:3000/',
    'https://vizhub.wustl.edu.example.org/', 'https://raw.githubusercontent.com/foo/other/'];
  let calls = 0;
  const rows = await monitor(unsafe.map(url => ({ ...target, url, sources: [url] })),
    { pause, read: async () => { calls++; return ok; } });
  assert.equal(calls, 0);
  assert.ok(rows.every(r => r.status === 'skipped' && r.url === null));
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
  assert.ok(approved(target.url));
});

test('does not follow redirects and isolates a rate-limited provider', async () => {
  const other = { ...target, url: 'https://hgdownload.soe.ucsc.edu/hubs/abc' };
  const calls = [];
  const read = async url => {
    calls.push(url);
    return url === other.url ? { http: 302, headers: { location: host + '?secret' } } : { http: 429 };
  };
  const rows = await monitor([...targets(3), other], { read, pause });
  assert.equal(calls.length, 2);
  assert.deepEqual(rows.map(r => r.reason), ['HTTP 429', 'Rate limited', 'Rate limited', 'Redirect not followed']);
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
});

test('bounds provider outages and reports unfinished checks separately from failures', async () => {
  const read = async () => { throw Object.assign(new Error('secret'), { code: 'CERT_HAS_EXPIRED' }); };
  const rows = await monitor(targets(5), { pause, read });
  assert.equal(rows[0].reason, 'Expired certificate');
  assert.equal(rows[4].status, 'deferred');
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
  const [limit] = await monitor([target], { pause, read, deadline: 0 });
  assert.equal(limit.reason, 'Time limit');
});
