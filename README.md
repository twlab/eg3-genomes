# EG3 GenomeHub catalog

This repository is the editable source for the [WashU Epigenome Browser](https://github.com/twlab/eg3) genome catalog. The [published index](https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/index.json) points the picker to three GenomeHubs. A browser loads the assembly file it needs from the same directory.

## Change a genome on GitHub

1. Open [source/assemblies](source/assemblies) and choose an assembly, for example [hg38](source/assemblies/hg38).
2. Select the JSON file to edit, click the pencil and make a change. To update a gene release, edit [annotationTracks.json](source/assemblies/hg38/annotationTracks.json). If the old track also opens by default, update [genome.json](source/assemblies/hg38/genome.json) as well.
3. Commit the change on a new branch and open a pull request. Review the **Build GenomeHub catalog** check. Its summary lists changed files. Ask a maintainer to check the linked track data before merging.
4. Merge the PR. GitHub Actions automatically publishes changed JSON files to S3. Open [Actions](https://github.com/twlab/eg3-genomes/actions/workflows/build.yml), select the **main** run for the merged commit, and check **S3 publication**. You can also download the full **eg3-genomes** ZIP there.

| Editable file | What to change |
| --- | --- |
| [source/index.json](source/index.json) | Hub order and the initially selected hub |
| [source/hubs/](source/hubs) | Species, assembly IDs, display names and logos in each hub |
| `source/assemblies/<ID>/genome.json` | Initial position, default tracks, sequence URL and SNP search |
| `annotationTracks.json` | Annotation menus, gene search and track options. See the [verified refBed releases and search examples](docs/refbed-releases.md). |
| `publicHubs.json` | Searchable public data hub listings for this assembly |
| [`hubs/<slug>.json`](docs/public-track-hubs.md) | Track definitions for each new public data hub |
| [`collections/encode-*.json.gz`](docs/encode.md) | Generated metadata for the ENCODE track picker |
| `cytobands.json` | Ideogram bands |
| `chromosomes.json` | Contig names, lengths and order |

Keep assembly IDs stable for existing links and saved sessions. Give a new coordinate system its own ID. A single assembly can appear in multiple hubs. Add a species to a hub and its assembly directory in the same change. Keep credentials, signed URLs and private datasets out of this public repository.

## Check public data availability

Open [Public catalog health](https://github.com/twlab/eg3-genomes/actions/workflows/catalog-health.yml) and select a run to see which files failed, where they appear in EG3 and how much of each collection was checked. The [monitoring guide](docs/catalog-health.md) explains the weekly sample, browser access checks and how to run the check again. The monitor has read-only access and runs independently of publication.

## Review gene annotations

The build summary counts assemblies with reference search, file search, or both. The [gene annotation audit](docs/gene-annotations.md) shows how to list each assembly’s default tracks and search sources, check for mismatches, and pilot a new release while keeping saved views usable.

## Explore UCSC GenArk

[The GenArk hub](source/hubs/genark.json) has `"ucscGenArk": true`. In compatible EG3 versions, **Explore UCSC GenArk** opens the [UCSC directory](https://hgdownload.soe.ucsc.edu/hubs/) on demand. Users can search locally by common or scientific name, assembly name or accession, then filter by group. For example, search for `giant panda`, select **Mammals** and open `GCF_002007445.2`.

- Site collections and their assembly files stay curated here. For the same accession, the site definition always wins. A missing site file remains an error so saved views cannot silently change.
- Other accessions come from UCSC. The browser loads the directory when a visitor chooses to explore it or follows a directory-only link. It checks the accession against the listing and requests the selected assembly's hub and chromosome sizes. Gene tracks follow the same priority as the importer below. UCSC availability and annotation support vary.
- New UCSC entries appear when a new page next reads the directory. They require no repository update, S3 upload or scheduled job. To pin a definition or change tracks, import it into the catalog below. Keep the versioned ID and verify its coordinates before publishing.
- A mirror can remove the field or set it to `false` and rebuild the index to disable discovery. This also disables links and sessions that depend on directory-only entries. Older EG3 versions ignore the field.

## HPRC Pangenome

The `hprcRelease2` field in the [GenArk hub](source/hubs/genark.json) pairs 232 sample IDs with 464 versioned [UCSC HPRC accessions](https://hgdownload.soe.ucsc.edu/hubs/HPRC/index.html). The browser exposes the pairs as a searchable collection. The index contains the sample, population code when available, and ordered accessions. It requires no extra assembly JSON files.

- Search for `HG00438`, `CHS` or `GCA_018471515.2`. **Hap 1** and **Hap 2** open the corresponding native UCSC assembly without loading the whole GenArk directory. Each opens one gene model, preferring CAT then Liftoff, and ONT methylation when provided.
- **Compare epigenomes** reads the [HPRC portal](https://epigenome.humanpangenome.org/?tab=sample) [track table](https://epigenome.humanpangenome.org/data/tracks.tsv) on demand. It uses the portal's own paired alignments on hg38 or CHM13 v2.0. The browser selects compatible gene and epigenome tracks by sample, reference and query ID. Each data provider hosts its own tracks.
- To disable the paired picker only, remove `hprcRelease2` and rebuild. Disabling `ucscGenArk` also disables the paired picker.

### HPRC Release 2 assembly identity

The [HPRC correction notice](https://github.com/human-pangenomics/hprc_intermediate_assembly/blob/main/data_tables/README.md#known-issues) describes a phase correction in v1.1.0. For three samples, the `genbank_accession` fields in the [Release 2 manifest we checked](https://github.com/human-pangenomics/hprc_intermediate_assembly/blob/2a7e3a5b1ca10454762699176b1a0a1027ccbf21/data_tables/assemblies_release2_v1.0.index.csv) still point to the other assembly in the pair. See [HPRC issue 22](https://github.com/human-pangenomics/hprc_intermediate_assembly/issues/22).

| Sample | Hap 1 accession | Hap 1 contigs | Hap 2 accession | Hap 2 contigs |
| --- | --- | ---: | --- | ---: |
| HG01978 | GCA_018472865.2 | 97 | GCA_018472845.2 | 83 |
| HG02257 | GCA_018466845.2 | 113 | GCA_018466835.2 | 79 |
| HG03516 | GCA_018469425.2 | 74 | GCA_018469415.2 | 72 |

All 518 versioned contig names and lengths in these six FASTA indexes match the corresponding GenArk chromosome sizes above. None match the accessions listed in those manifest rows. This identifies the assembly for each file. It does not establish parental origin. Graph path names, track files and accession-based URLs stay unchanged.

### Refresh the sample list

From the repository root, run the optional refresh with Python 3 and rebuild with Node.js 22.

```sh
python3 tools/hprc-release2.py
python3 -B tools/test_hprc_release2.py
git diff -- source/hubs/genark.json
node tools/build.mjs
```

The [refresh script](tools/hprc-release2.py) checks the [current release table](https://github.com/human-pangenomics/hprc_intermediate_assembly/blob/main/data_tables/assemblies_release2_v1.0.index.csv) against the UCSC hub and [portal samples](https://epigenome.humanpangenome.org/data/samples.tsv). It requires the complete R2 sets, unique accessions and both phases. For the three samples above it checks both v1.1.0 FASTA indexes against the full GenArk chromosome size lists, removing only the expected `sample#phase#` prefix. It accepts either the original or corrected accession order for these exact versions. It stops before writing if the files disagree or any resulting assignment differs from the reviewed catalog. Investigate changes against the source files before revising the pinned pairs.

Review membership and upstream schema changes before adapting the script to another release. Verify representative **Hap 1**, **Hap 2** and comparison views, then use the normal PR workflow. The build and publication jobs use the reviewed pairs in Git and never run the network refresh. Changes to available assays in the portal's track table are picked up on a fresh page when the browser supports their format.

## ENCODE and 4DN

**Tracks → ENCODE** searches the current assembly’s public signals, contact maps and annotations. The [refresh guide](docs/encode.md) covers the IGV and ENCODE sources, assembly coverage, reproducible builds and static hosting. The 4DN picker uses IGV’s public tables directly. The data files stay with their respective projects.

## Configure SNP search

Edit the top-level `snpSearch` field in [hg38/genome.json](source/assemblies/hg38/genome.json) or [hg19/genome.json](source/assemblies/hg19/genome.json). EG3 reads this setting in **Find a region**. Set it to `false` to hide the field, including on hg19 and hg38. Omitting it keeps the built-in defaults on those two assemblies for older catalogs.

| Assembly | Value of `snpSearch` | Location for `rs7412` |
| --- | --- | --- |
| hg38 | `{"species":"human","assembly":"GRCh38"}` | `chr19:44908822-44908822` |
| hg19 | `{"species":"human","assembly":"GRCh37"}` | `chr19:45412079-45412079` |

On other assemblies, leave the field out unless you have verified the species and assembly against a known [Ensembl variation](https://rest.ensembl.org/documentation/info/variation_id). Check the exact `assembly_name` of the matching location. For example, a human T2T assembly has different coordinates from GRCh38. EG3 selects the [GRCh37 server](https://grch37.rest.ensembl.org/documentation/info/variation_id) automatically for GRCh37. Only the species and assembly belong in the setting.

After publication, reload a browser that supports this setting and test a known ID on the updated assembly. The change is independent of the SNP display track.

## Build or import locally

Use Node.js 22 from the repository root. No package installation or cloud credentials are needed to build.

```sh
node tools/build.mjs
```

The build validates the editable tree, generates `genomes/index.json` and one `genomes/<ID>.json` per assembly, checks those files with the browser’s parser, then validates and copies the referenced [track hubs](docs/public-track-hubs.md) to `genomes/<ID>/hubs/`. Only changed files are rewritten. The generated folder is ignored by Git. A clean build validates all files. Pull requests also compare against their base to catch incompatible coordinates or missing IDs.

To add a [UCSC GenArk](https://hgdownload.soe.ucsc.edu/hubs/) assembly, replace the example with a new accession, including its version. The elephant example below is already present, so it is safe to try.

```sh
node tools/genomehub.cjs genark GCA_030020305.1 source --cache genark-cache
node tools/build.mjs
```

For a batch, substitute a TSV like [genark-pilot.tsv](tools/genark-pilot.tsv) for the accession. Imports preserve existing entries. The first available gene model opens by default in the order RefSeq, GenBank, Ensembl and Augustus. The browser reads linked UCSC files directly. Search requires compatible indexes. See the [GenomeHub guide](https://github.com/twlab/eg3/blob/main/docs/docs/genomehub.md).

## Automatic publishing

The [workflow](.github/workflows/build.yml) checks pull requests offline. After a merge or other push to `main`, it compares the validated build with the entire public catalog. It uploads only changed files, verifies public reads and publishes the index last if needed. A change to hg38 alone usually updates just [hg38.json](https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/hg38.json).

Edit `source/` here and let GitHub handle publication. No AWS account or browser rebuild is needed for a catalog edit. See the [publishing guide](docs/publishing.md) for the workflow, permissions, dry run, retry, pause and rollback instructions.

## Use the catalog in EG3

To connect a mirror, add the following setting to its existing `config.json`, preserving other settings.

```json
{
  "genomeCatalogUrl": "https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/index.json"
}
```

## Provenance and reuse

The initial sources came from [EG3 #181](https://github.com/twlab/eg3/pull/181) and the 100-assembly GenArk pilot. Two UCSC Table Browser attribution links omit a legacy session parameter. The browser software is distributed under the [Washington University agreement](LICENSE.txt). Cite Li D et al., *Nucleic Acids Research*, gkz348 (2019). For the GenArk data, credit [Clawson et al. (2023)](https://doi.org/10.1186/s13059-023-03057-x) and review the [UCSC terms](https://genome.ucsc.edu/conditions.html) and each upstream data provider’s terms. Genome sequences, gene models and search indexes stay on their respective hosts.

[Publisher provenance and updates](tools/README.md)
