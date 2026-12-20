# Gene annotations and search

Use this audit before changing an annotation release. It answers two separate questions for each assembly. Which tracks open by default? Which sources can the browser search by gene name or ID?

## Check coverage

The **Build GenomeHub catalog** workflow includes a **Gene annotations** summary. It reads the validated assembly files offline. For the full table, use Node.js 22 from the repository root.

```sh
node tools/build.mjs
node tools/annotation-audit.mjs
node tools/annotation-audit.mjs --tsv > ../gene-annotations.tsv
```

Open the TSV in a spreadsheet. Each row covers one assembly ID, even if the assembly belongs to several hubs. The audit excludes assemblies discovered on demand from UCSC, user tracks and sessions. Never put reports in `genomes/`, which is reserved for files that will be published.

| Column | Meaning |
| --- | --- |
| `references` | Distinct `geneAnnotation` collection names in the menu or defaults. A reference tab can query several collections together. |
| `defaultReferences` | Collections that normally contact the gene service when the browser opens. |
| `files`, `defaultFiles` | Number of distinct refBed or bigGenePred data URLs, and names of file tracks that open by default. |
| `fileIndexes` | Distinct configured file search sources available on a fresh view. |
| `firstIndex` | Name of the first indexed track in the annotation menu. EG3 can preload this source even while its track is hidden. |
| `notes` | Check assembly aliases, conflicting names or URLs, long chromosomes and tracks present only in defaults. |

### Baseline

The [catalog before the first audit](https://github.com/twlab/eg3-genomes/tree/2bbcd4c609109b9a5e3840ea25b2e200f06f95aa) had 167 curated assemblies. The counts below describe configuration. Network availability, data coverage and agreement with the gene service require separate checks.

| Configured search | Assemblies | Interpretation |
| --- | ---: | --- |
| Reference only | 47 | Only **Reference genes** is searchable. Some of these assemblies also display files. |
| Mixed | 1 | hg38 has indexed GENCODE v50 plus **Reference genes**. |
| File only | 90 | GenArk assemblies with indexed bigGenePred annotations. |
| Display only | 27 | 17 assemblies have unindexed refBed files and 10 have unindexed GenArk gene predictions. |
| No gene track | 2 | danRer7 and gorGor4 have no configured gene model. |

Across 48 assemblies, 67 distinct assembly and collection pairs use the reference service. Of those, 61 open by default across 47 assemblies. The remaining assembly, aplCal3, opens a refBed and still offers a service-backed annotation. Removing all service tracks from defaults would leave other search and saved-session dependencies.

## Changing a release

1. Identify the assembly, collection, release and original data. Preserve an existing collection's exact transcript IDs, zero-based half-open intervals, strands, coding boundaries, exons, classes and description fields. Retain structured MANE metadata. If the source has changed, give it a distinct versioned track name.
2. Confirm chromosome names and lengths against `chromosomes.json`. Review unmatched contigs and record counts. Check both strands and transcript ends. Keep unresolved records for review. Do not silently shift coordinates or discard rows.
3. For [refBed](https://epgg.github.io/tracks/searchable-refbed), prepare BGZF data, a coordinate index and a name index. Point `options.searchIndex` to the names file. EG3 assumes the data URL plus `.tbi` for coordinates unless you set `indexUrl`. For records beyond 2^29 bases on a chromosome, use [CSI](https://www.htslib.org/doc/tabix.html) and an explicit `.csi` URL after deploying a [compatible browser](https://github.com/twlab/eg3/pull/201).
4. For bigGenePred, verify that the file has the embedded name index and that the matching `.ix` and `.ixx` files resolve IDs to transcripts. Use `options.searchTrix` for the `.ix` file. Provide `options.searchTrixIndex` when the companion cannot be inferred. A displayable bigGenePred alone does not enable search.
5. Validate the exact files with HTTPS byte ranges and CORS from each site. Use versioned URLs. Check symbol, alternate ID and transcript searches, multiple isoforms, disjoint loci, exon previews, descriptions, the coordinate jump and reload. Inspect the browser's network requests. Test without the legacy API for file-only behavior.
6. Add a new entry in `annotationTracks.json` under a distinct name. Menu order determines the first indexed source. The first indexed menu entry takes search priority over **Reference genes** even if the displayed defaults stay the same. Confirm that choice before publication. A default-only file can lose its search tab when the user hides it.
7. Verify existing sessions, track selection and comparison assemblies before separately changing `genome.json` defaults. Preserve the order of curated tracks. Keep prior files and service routes available for older links, mirrors and sessions. To roll back a catalog change, revert the specific menu and default entries and check the published assembly again.

### Published collections and compatibility

The [release notes and search examples](refbed-releases.md) cover successive migrations from the service to indexed files. They include [primates and livestock](refbed-primates-livestock.md), [frog and zebrafish](refbed-releases.md#frog-and-zebrafish), [dog, rat and fly](refbed-releases.md#dog-rat-and-fly), [human assemblies](refbed-releases.md#human-assemblies) and [corrected exon models](refbed-releases.md#corrected-exon-models). The current defaults open eight service collections across eight assemblies.

For assemblies with unplaced scaffolds, see [how to limit autocomplete to configured chromosomes](refbed-releases.md#why-some-rows-are-outside-search). The audit recognizes the historical service target `Creinhardtii506` only for `Creinhardtii5.6`. A file pointing to a different assembly is still flagged.

Before retiring any API, test older sessions and hub imports, bulk symbol lookups in Region Sets, and the 3D viewer. These can still use the service even when a file supplies the main search tab. Review [EG3 search sources](https://github.com/twlab/eg3/blob/main/eg-tracks/src/geneSearch/sources.ts), [reference rendering](https://github.com/twlab/eg3/blob/main/eg-tracks/src/getRemoteData/fetchTypeMap.tsx) and [bulk lookup](https://github.com/twlab/eg3/blob/main/eg-tracks/src/models/util.ts) when changing these rules.
