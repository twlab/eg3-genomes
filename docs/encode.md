# ENCODE track collections

EG3 uses **Tracks → ENCODE** to search one assembly and category at a time. The files in this repository contain metadata only. When someone adds a track, EG3 reads the data from the [ENCODE public bucket](https://registry.opendata.aws/encode-project/). The browser never downloads the ENCODE file manifest or stores a temporary download URL. Assembly definitions, public hub lists and the GenomeHub index stay unchanged.

## Sources and coverage

The [IGV ENCODE tables](https://github.com/igvteam/igv-data/tree/f6ba365a4baab5fb9617ed282c00e4e8d126f9ab/data/encode) supply the file and experiment accessions, biosample, assay, target, replicates, output and lab. The [ENCODE manifest](https://encode-public.s3.amazonaws.com/encode_file_manifest.tsv) (about 1 GB) supplies the release status, assembly, format, experiment, size and permanent object path. Each row must agree across the two sources. Use the accession to check the [original experiment and citation information](https://www.encodeproject.org/).

| Assembly | ChIP signals | Other signals | Contact maps | Peaks & annotations |
| --- | ---: | ---: | ---: | ---: |
| hg38 | 50,956 | 49,526 | 3,496 | 61,696 |
| hg19 | 18,727 | 23,892 | 175 | 17,371 |
| mm10 | 10,614 | 9,416 | 111 | 13,893 |
| mm9 | — | 33 | 36 | — |
| dm6 | 7,741 | — | — | 3,260 |
| ce11 | 6,040 | — | — | 2,405 |

The initial snapshot has 279,388 distinct released files. Its manifest was last modified on 2026-12-19 and has SHA-256 `69d6ef929d778a001ef96358498d96021613d9d9af15029af31f43c93eaa6cf6`. The join excluded 30,325 archived files, 33,971 unsupported rows (including TSV, BEDPE and VCF) and 935 paths with a different file suffix. The two missing mm9 categories contained only archived files. New releases and corrections require a refresh.

The separate **4DN** entry reads [IGV's per-assembly 4DN lists](https://github.com/igvteam/igv-data/tree/main/data/4dn) directly. The 4DN project hosts the data. There are no 4DN files to publish here.

## Refresh the ENCODE snapshot

Use Python 3.9 or later and Node.js 22. Work on a branch and keep the inputs outside the repository. Choose an empty directory for each new download. The script uses the pinned IGV commit in [tools/encode.py](../tools/encode.py). To adopt newer IGV tables, review their changes and update the pin as part of the same PR.

```sh
snapshot=$(mktemp -d)
python3 tools/encode.py --download "$snapshot"
python3 tools/encode.py --offline "$snapshot" --check
node tools/build.mjs
node --test tools/publish.test.mjs
```

Record the printed manifest digest, counts and exclusions in the PR and update the table here. Keep the downloaded snapshot for reproducing the run. The public manifest changes over time. To regenerate files from that snapshot, use `--offline "$snapshot"` without `--check`. To inspect one source file, run the following from the repository root.

```sh
gzip -dc source/assemblies/hg38/collections/encode-chip.json.gz | python3 -c 'import json, sys; print(json.load(sys.stdin)["rows"][0])'
```

Review one public track per category for the expected assembly, byte-range support and CORS. Commit the generated `source/assemblies/<ID>/collections/encode-<category>.json.gz` files. The offline build validates each one and writes plain JSON to `genomes/<ID>/collections/`. Categories are `chip`, `signals`, `hic` and `other`. New assemblies and categories require coordinated changes in [the catalog validator](../tools/track-hubs.mjs) and [the browser menu](https://github.com/twlab/eg3/blob/main/eg-browser/src/lib/collections.ts).

Each file contains `genome`, `category` and `rows`. Each row holds 11 strings in order — file accession, biosample, assay, target, biological replicate, technical replicate, output, file format, lab, experiment accession and a public directory of the form `YYYY/MM/DD/uuid`. EG3 builds the exact ENCODE S3 path from that directory, the accession and the validated extension.

## Publish or mirror

Merge after the offline checks pass. Check [automatic publication](publishing.md) and test a file such as `hg38/collections/encode-chip.json`. The publisher sends gzip-compressed JSON using HTTP content encoding. The existing permissions and conditional writes cover the new keys. No step in CI downloads the upstream tables.

For a static mirror, copy the full built catalog, including the `collections/` directories, next to your genome index. The downloadable artifact contains ordinary JSON ready for a static server. Point EG3's `genomeCatalogUrl` at that index. If no catalog URL is configured, the ENCODE panel uses the WashU catalog. Opening a genome does not load any collection.
