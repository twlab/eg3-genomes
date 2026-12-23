# Public catalog health

[Open the weekly report](https://github.com/twlab/eg3-genomes/actions/workflows/catalog-health.yml). Select a run and scroll to **Public catalog health**. To run it again, use **Run workflow** on `main`. The schedule is Tuesday at 09:37 UTC.

A green workflow means the report was generated. Check the counts in its summary for data problems. The **catalog-health** artifact contains `catalog-health.json` for 30 days. Each result includes its assembly or collection, source entries, file role, public URL when eligible and individual checks. Search the JSON for a track name or hostname. When one URL is shared by multiple entries, fix or verify all of the listed sources.

## What gets checked

| Resources | Frequency |
| --- | --- |
| Published index, assembly JSON, twoBit references, defaults and annotation menus | Every week |
| Declared indexes, inferred Tabix and BAM indexes, configured refBed name and UCSC Trix indexes | Every week for the tracks above |
| Public hub documents, ENCODE manifests, 4DN tables, UCSC hub registry, GenArk directory and HPRC epigenome table | Every week |
| Track data and indexes inside this repository’s own hub JSON files | One of eight groups each week |
| ENCODE data files | Two rows per collection each week |

**Selected** counts the URLs scheduled for this run. **Available** counts the inventory, including unsampled files. A URL used in multiple places is counted once. A selected file may still be skipped or deferred. The hub rotation uses sorted data URLs and keeps companion indexes together. With an unchanged catalog, eight consecutive weeks cover the local hubs. The rotation changes on Mondays UTC. ENCODE is a spot check.

Only files in the validated build and specific browser directory URLs supply targets. The monitor never follows links inside remote hubs or directories. It does not query the legacy gene service or enumerate on-demand assemblies. A gene track without an optional name search file can still display normally. Use the [offline annotation audit](gene-annotations.md) to review search coverage.

## Interpreting a finding

The monitor sends anonymous HTTPS GET requests with the WashU and AWS mirror origins. A pass requires both. A warning such as a timeout can stop the check before the second request. The summary groups the first detected problem by host and shows an affected origin when results differ. Check the JSON for details.

| Finding | Next step |
| --- | --- |
| HTTP 404 or 410 | Check the data path and its companion file. EG3 normally appends `.tbi` or `.bai`, and infers `.ixx` from a Trix `.ix`. Check explicit index overrides too. |
| HTTP 401 or 403 | Confirm anonymous access with the provider. A denial alone cannot establish whether a file is missing. |
| CORS | Check the host’s `Access-Control-Allow-Origin` for `https://epigenomegateway.wustl.edu` and `https://epigenomegateway.org`. |
| Range ignored, invalid or encoded | Check for HTTP 206 and an accurate `Content-Range` on the original file bytes. Track data that EG3 reads by position must support byte ranges. Whole-file indexes and hub documents may return 200. |
| Empty response or unexpected web page | Check whether the link now points to a landing page, a sign-in screen or an empty object. |
| Warning | Recheck the network, TLS certificate or provider status. Redirects need review. The monitor never follows them. |
| Skipped | Review the URL and the approved public hosts in [health-probe.mjs](../tools/health-probe.mjs). Keep signed URLs, credentials and private links out of the catalog. |
| Deferred | Retry later. The monitor stops a host on HTTP 429 or four consecutive temporary failures. The overall network budget is 24 minutes. |

The monitor requests bytes 0–63 for range readers. For whole-file readers it starts a normal GET. It retains at most 64 bytes per response and closes the stream early. This can detect reachability issues and common error pages. It cannot verify an entire file, genomic coordinates, index freshness or browser rendering. Confirm the affected track in EG3 before changing data.

## Local checks

Use Node.js 22 at the repository root.

```sh
node tools/build.mjs
node --test tools/health-*.test.mjs
node tools/catalog-health.mjs --plan
```

Those commands work offline. To make public requests, run `node tools/catalog-health.mjs --check`. Each host gets one request at a time with a 200 ms pause and a 10 second timeout. Up to six hosts can run concurrently. The report is written outside `genomes/`.

Pull requests run the offline checks only. The scheduled workflow has read-only repository access, uses no cloud credentials and cannot publish or repair data. Findings produce a summary and an Actions warning. They never block publication. Propose any corrections in a separate catalog pull request.
