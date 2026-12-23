import { get } from 'node:https';
import { setTimeout as wait } from 'node:timers/promises';

const origins = ['https://epigenomegateway.wustl.edu', 'https://epigenomegateway.org'];
// New data hosts need review before a scheduled job can contact them.
const hosts = new Set([
  'washu-track-host.s3.amazonaws.com', 'targetepigenomics.s3.amazonaws.com',
  'encode-public.s3.amazonaws.com', '4dn-open-data-public.s3.amazonaws.com',
  'hprc-epigenome.s3.amazonaws.com', 'hprc-epigenome.s3.us-east-2.amazonaws.com',
  'vizhub.wustl.edu', 'wangcluster.wustl.edu', 'epigenome.wustl.edu', 'wangftp.wustl.edu',
  'epgg-test.wustl.edu', 'egg.wustl.edu', 'target.wustl.edu', 'epigenome.humanpangenome.org',
  'hgdownload.soe.ucsc.edu', 'api.genome.ucsc.edu',
]);

export function approved(value) {
  if (typeof value !== 'string' || /[\s\\?#]/.test(value)) return false;
  const url = URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  if (url.hostname === 'raw.githubusercontent.com') return url.pathname.startsWith('/igvteam/igv-data/main/data/4dn/');
  if (url.hostname === 's3-us-west-2.amazonaws.com') return url.pathname.startsWith('/gaulton-lab-ucsc/');
  return hosts.has(url.hostname);
}

const size = 64;
function readPrefix(url, origin, range) {
  return new Promise((resolve, reject) => {
    // Node's HTTPS client does not follow redirects, send ambient credentials
    // or inflate the body. Stop even when the server ignores the Range header.
    const request = get(url, {
      signal: AbortSignal.timeout(10000),
      headers: {
        Origin: origin, 'Accept-Encoding': 'identity',
        'User-Agent': 'EG3-Catalog-Health/1 (+https://github.com/twlab/eg3-genomes)',
        ...(range && { Range: 'bytes=0-' + (size - 1) }),
      },
    }, response => {
      const { statusCode: http, headers } = response;
      let prefix = Buffer.alloc(0);
      function finish() {
        resolve({ http, headers, prefix });
        response.destroy();
      }
      response.on('error', reject);
      if (http !== 200 && http !== 206) return finish();
      response.on('data', chunk => {
        prefix = Buffer.concat([prefix, chunk.subarray(0, size - prefix.length)]);
        if (prefix.length === size) finish();
      });
      response.on('end', finish);
    });
    request.on('error', reject);
  });
}

export function classify({ http, headers, prefix }, origin, range) {
  const result = (status, reason) => ({ status, reason, http });
  if (http >= 300 && http < 400) return result('warning', 'Redirect not followed');
  if (http === 408 || http === 429 || http >= 500) return result('warning', 'HTTP ' + http);
  if (http !== 200 && http !== 206) return result('error', 'HTTP ' + http);
  if (!prefix.length) return result('error', 'Empty response');
  if (/^text\/html/i.test(headers['content-type']) ||
      /^\s*<(?:!doctype\s+html|html|head|body|error)\b/i.test(prefix.toString())) {
    return result('error', 'Unexpected web page');
  }
  if (range) {
    if (http !== 206) return result('error', 'Range ignored');
    const match = /^bytes 0-(\d+)\/(\d+)$/i.exec(headers['content-range']);
    if (!match || Number(match[1]) + 1 !== prefix.length ||
        Math.min(size, Number(match[2])) !== prefix.length ||
        (headers['content-length'] && Number(headers['content-length']) !== prefix.length)) {
      return result('error', 'Invalid byte range');
    }
    if (headers['content-encoding'] && headers['content-encoding'] !== 'identity') {
      return result('error', 'Encoded byte range');
    }
  }
  const allow = headers['access-control-allow-origin'];
  if (allow !== '*' && allow !== origin) return result('error', 'CORS');
  return result('ok', 'OK');
}

function networkReason(error) {
  if (error.name === 'AbortError' || error.code === 'ETIMEDOUT') return 'Timeout';
  if (error.code === 'ENOTFOUND' || error.code === 'EAI_AGAIN') return 'DNS lookup failed';
  if (error.code === 'ECONNRESET') return 'Connection reset';
  if (error.code === 'CERT_HAS_EXPIRED') return 'Expired certificate';
  if (/CERT|TLS|SSL|ISSUER/.test(error.code)) return 'TLS verification failed';
  return 'Network failure';
}

async function probe(target, read, pause) {
  const checks = [];
  for (const origin of origins) {
    await pause();
    let response;
    try {
      response = await read(target.url, origin, target.range);
    } catch (error) {
      // Never include exception messages, response text or redirect locations in artifacts.
      checks.push({ status: 'warning', reason: networkReason(error), origin });
      break;
    }
    const check = classify(response, origin, target.range);
    checks.push({ ...check, origin });
    if (check.status === 'warning') break;
  }
  const first = checks.find(c => c.status === 'error') ?? checks.find(c => c.status === 'warning') ?? checks[0];
  const origin = checks.length === 2 && checks[0].reason !== checks[1].reason ? first.origin : undefined;
  return { ...first, origin, checks };
}

// One stream per provider, up to six providers at once. Give slow or
// rate-limited hosts a break and account for every unfinished resource.
export async function monitor(targets, {
  read = readPrefix, pause = () => wait(200), deadline = Date.now() + 24 * 60000,
} = {}) {
  const queues = new Map();
  const rows = targets.map(({ url, group, kind, sources, range = false }) => {
    const safe = sources.map(s => s.replace(/(?:https?:)?\/\/\S+/gi, '[URL]'));
    if (!approved(url)) return {
      url: null, group, kind, sources: safe,
      status: url ? 'skipped' : 'error', reason: url ? 'Review URL or host' : 'Missing URL',
    };
    const row = { url, group, kind, sources: safe, range };
    const host = new URL(url).hostname;
    if (!queues.has(host)) queues.set(host, []);
    queues.get(host).push(row);
    return row;
  });

  const pending = [...queues.values()].sort((a, b) => b.length - a.length);
  async function worker() {
    while (pending.length) {
      let consecutive = 0;
      let stop;
      for (const row of pending.shift()) {
        if (Date.now() >= deadline) stop = 'Time limit';
        if (stop) {
          Object.assign(row, { status: 'deferred', reason: stop });
          continue;
        }
        const result = await probe(row, read, pause);
        Object.assign(row, result);
        const last = result.checks.at(-1);
        if (last.http === 429) stop = 'Rate limited';
        consecutive = last.status === 'warning' && !(last.http >= 300 && last.http < 400) ? consecutive + 1 : 0;
        if (consecutive >= 4) stop = 'Provider unavailable';
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, pending.length) }, worker));
  return rows;
}
