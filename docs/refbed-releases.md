# Searchable gene annotation releases

## First release for sacCer3 and hg38

The catalog adds file-backed copies of three existing service collections. In **Regions**, select a search tab to use that collection even when its track is hidden. In **Tracks → Annotation Tracks**, choose the same label to draw the models.

| Assembly and collection | Source file | Transcripts | Loci | When it loads |
| --- | --- | ---: | ---: | --- |
| [sacCer3](../source/assemblies/sacCer3/annotationTracks.json) · SGD (file) | `sgdGene_load` | 6,692 | 6,692 | First search index and default gene track |
| sacCer3 · RefSeq (file) | `ncbiRefSeq_load` | 6,125 | 6,125 | On selection |
| [hg38](../source/assemblies/hg38/annotationTracks.json) · MANE v1.0 (file) | `mane_select_v1.0.hg38.refbed` | 19,120 | 19,062 | On selection |

The original menu entries and **Reference genes** remain available. A saved yeast track named `sgdGene` still uses the original service. Fresh yeast views use `sgdGene_refBed` and keep the ruler. The hg38 defaults, including MANE v1.4, stay in place and GENCODE v50 stays first for search.

### How to check the release

- In sacCer3, search SGD for `ACT1` or `YFL039C`. Both should open the same transcript at `chrVI:53260-54696`. Switch to RefSeq for `NM_001179927.1`. Search RefSeq for `CRF1` to see separate matches on chromosomes IV and XIV.
- In hg38, search the MANE file for `LMNA`. Both transcripts should appear. The v1.0 source includes 19,062 MANE Select and 58 MANE Plus Clinical records. The index recognizes Ensembl and NCBI IDs from the original metadata. In a browser with [the updated transcript ordering](https://github.com/twlab/eg3/pull/203), `ENST00000677389.1` puts `NM_005572.4` first and `NP_733821.1` puts `NM_170707.4` first.
- Confirm that other file indexes wait until a tab is selected. A fresh yeast view can draw and search these files without contacting the gene service. Other features, including **Reference genes**, old tracks and bulk gene lookup, still use it.

### Provenance and verification

The [verification record](refbed-r1.json) includes the source checksums, builder version, file URLs, SHA-256 hashes and per-chromosome comparisons. The original inputs were the tab-separated import files from the legacy backend's `genomeData/<assembly>/` directories. The `r1` folder identifies the first file packaging of those collections. It does not indicate a new biological annotation release.

We compared every source row, BGZF record and Tabix readback with the corresponding public gene service response. The comparison used the full length of each configured chromosome, including the empty MANE result for chrM. It preserved duplicates and compared all 12 fields, including descriptions. Across 59 requests, all 31,937 records matched. This covers the listed chromosomes at the recorded times. It does not establish service search ranking or coverage of other contigs.

### Publishing another release

1. Follow the [refBed release guide](https://epgg.github.io/tracks/searchable-refbed#release) or use the [versioned tools](https://github.com/twlab/eg3/tree/be3b2e94e7e168bf8f53772ab3b9b8294079b62e/scripts). For example, run this with the scripts, source and matching assembly's `chromosomes.json` in your working directory.

   ```sh
   python prepare_refbed_release.py sgdGene_load release/sgdGene.refbed.gz \
     --chromosomes chromosomes.json
   ```

2. Keep the manifest. Review unmatched contigs and counts, then compare intervals, identifiers and metadata against the intended release. Upload the data and both indexes under a fresh release path on the track host. The catalog workflow only publishes the JSON definitions for these annotations. It does not upload refBed files.
3. Verify anonymous reads and checksums for all three files, HTTP 206 byte ranges and CORS from the browser origins. Add a unique track name, data URL and `options.searchIndex` to the assembly's `annotationTracks.json`. Set `indexUrl` explicitly for CSI. Menu order controls the first search tab. Only change `genome.json` when you intend to change the tracks drawn on startup.
4. Test a clean view and restore an older session. Merge the catalog change to publish. To roll back, revert the assembly edits and keep the versioned files available for saved sessions.
