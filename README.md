# EG3 GenomeHub catalog

This repository is the editable source for the [WashU Epigenome Browser](https://github.com/twlab/eg3) genome catalog. The [published index](https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/index.json) points the picker to three GenomeHubs. A browser loads the assembly file it needs from the same directory.

## Change a genome on GitHub

1. Open [source/assemblies](source/assemblies) and choose an assembly, for example [hg38](source/assemblies/hg38).
2. Select the JSON file to edit, click the pencil and make a change. To update a gene release, edit [annotationTracks.json](source/assemblies/hg38/annotationTracks.json). If the old track also opens by default, update [genome.json](source/assemblies/hg38/genome.json) as well.
3. Commit the change on a new branch and open a pull request. Review the **Build GenomeHub catalog** check. Its summary lists changed files. Ask a maintainer to check the linked track data before merging.
4. After the merge, open [Actions](https://github.com/twlab/eg3-genomes/actions/workflows/build.yml), select the successful run for the merged commit and download **eg3-genomes**. The ZIP contains the complete catalog. A maintainer publishes the changes separately.

| Editable file | What to change |
| --- | --- |
| [source/index.json](source/index.json) | Hub order and the initially selected hub |
| [source/hubs/](source/hubs) | Species, assembly IDs, display names and logos in each hub |
| `source/assemblies/<ID>/genome.json` | Initial position, default tracks and sequence URL |
| `annotationTracks.json` | Annotation menus, gene search and track options |
| `publicHubs.json` | Public data hubs |
| `cytobands.json` | Ideogram bands |
| `chromosomes.json` | Contig names, lengths and order |

Keep assembly IDs stable for existing links and saved sessions. Give a new coordinate system its own ID. A single assembly can appear in multiple hubs. Add a species to a hub and its assembly directory in the same change. Keep credentials, signed URLs and private datasets out of this public repository.

## Build or import locally

Use Node.js 22 from the repository root. No package installation or cloud credentials are needed to build.

```sh
node tools/build.mjs
```

The build validates the editable tree, generates `genomes/index.json` and one `genomes/<ID>.json` per assembly, then checks the output with the browser’s parser. Only changed files are rewritten. The generated folder is ignored by Git. A clean build validates all files. Pull requests also compare against their base to catch incompatible coordinates or missing IDs.

To add a [UCSC GenArk](https://hgdownload.soe.ucsc.edu/hubs/) assembly, replace the example with a new accession, including its version. The elephant example below is already present, so it is safe to try.

```sh
node tools/genomehub.cjs genark GCA_030020305.1 source --cache genark-cache
node tools/build.mjs
```

For a batch, substitute a TSV like [genark-pilot.tsv](tools/genark-pilot.tsv) for the accession. Imports preserve existing entries. The first available gene model opens by default in the order RefSeq, GenBank, Ensembl and Augustus. The browser reads linked UCSC files directly. Search requires compatible indexes. See the [GenomeHub guide](https://github.com/twlab/eg3/blob/main/docs/docs/genomehub.md).

## Publish and roll back

GitHub builds and S3 publishing are separate. This workflow has read-only repository permissions and no AWS credentials. A merge creates a downloadable build. It does not update S3.

1. Confirm which commit was last published. If multiple merges are pending, compare the full new catalog against the live files. The Actions summary covers one change at a time. Save the previous build for rollback.
2. From the extracted artifact, upload only the new or changed assembly JSON files to `s3://washu-track-host/public/eg3/genomes/`. Keep filename case. Use `Content-Type: application/json` and `Cache-Control: no-cache`. Do not add an extra folder, change bucket permissions or remove older files.
3. Confirm the public files return the expected data and support CORS from the browser origin. Upload `index.json` last if changed. Check a built-in genome and a GenArk-only ID such as `GCA_030020305.1` in a fresh tab. Cloud uploads can incur charges.
4. Record the published commit with a Git tag after verification. For rollback, rebuild the prior published commit, restore the affected definitions and prior index, and reconcile the source with a revert PR. Preserve files referenced by older links.

To connect a mirror, add the following setting to its existing `config.json`, preserving other settings.

```json
{
  "genomeCatalogUrl": "https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/index.json"
}
```

## Provenance and reuse

The initial sources came from [EG3 #181](https://github.com/twlab/eg3/pull/181) and the 100-assembly GenArk pilot. Two UCSC Table Browser attribution links omit a legacy session parameter. The browser software is distributed under the [Washington University agreement](LICENSE.txt). Cite Li D et al., *Nucleic Acids Research*, gkz348 (2019). For the GenArk data, credit [Clawson et al. (2023)](https://doi.org/10.1186/s13059-023-03057-x) and review the [UCSC terms](https://genome.ucsc.edu/conditions.html) and each upstream data provider’s terms. Genome sequences, gene models and search indexes stay on their respective hosts.

[Publisher provenance and updates](tools/README.md)
