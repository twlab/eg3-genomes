# Public track hubs by assembly

The **Tracks → Public Data Hubs** menu reads the selected assembly's `publicHubList`. Opening a hub downloads its track definitions on demand. Each hub stays separate from the genome JSON so a browser can open a genome without downloading thousands of track records.

## Add or update a hub

1. Check the assembly against the source. Split multi-species projects by reference genome. Confirm that public data files and any indexes support HTTPS, byte ranges and CORS from the browser.
2. In `source/assemblies/<ID>/hubs/`, add a JSON array like [the mouse eye hub](../source/assemblies/mm10/hubs/eye.json). Use a short lowercase filename with letters, digits, hyphens or underscores. Give each track a unique name, a supported type and a permanent, public HTTPS URL. Use `metadata.Sample`, `metadata.Assay` and `metadata.Project` for browsing. Set `metadata.genome` to the exact assembly ID. Omit `showOnHubLoad` or set it to false. Do not include credentials, query strings or private links.
3. Edit the same assembly’s [publicHubs.json](../source/assemblies/mm10/publicHubs.json). Use the exact count of tracks. Add a description in `publicHubData` if the collection is new. For example, the listing for the mouse eye hub uses these fields.

```json
{
  "collection": "Tissue and cell atlases",
  "name": "Eye Epigenome",
  "numTracks": 26,
  "oldHubFormat": false,
  "url": "https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/mm10/hubs/eye.json",
  "description": "Retinal cell types and chromatin organization. https://epigenome.wustl.edu/EyeEpigenome/"
}
```

4. Review the diff and open a PR. To check locally, run `node tools/build.mjs`, `node --test tools/publish.test.mjs` and optionally `node tools/publish.mjs genomes` for a read-only comparison with S3. The build rejects unlisted files, mismatched counts and cross-assembly references. Start from a clean build folder after renaming or removing a hub.
5. After merge, check [publication](publishing.md). The publisher verifies each new hub at `s3://washu-track-host/public/eg3/genomes/<ID>/hubs/<slug>.json` before updating the assembly listing. Reload the browser, search for the project, load the hub, and test a track. Future edits to the same hub file follow this process even when only the contents change.

Existing external hubs keep their original links. Only the JSON definitions are published here. Data files and indexes stay with their providers. Mirrors can use the absolute links as supplied. To self-host the definitions too, copy the nested folders and replace the hub URL prefix in the mirror's assembly files.

## Initial collections

Counts represent tracks in the public project browsers. They exclude portal navigation tracks such as a shared reference gene annotation and human–mouse alignment.

| Source | hg38 | mm10 | rheMac10 | calJac4 | mCalJa1.2.pat.X |
| --- | ---: | ---: | ---: | ---: | ---: |
| [TaRGET-II, Data Release 1](https://data.targetepigenomics.org/) | | 2,867 | | | |
| [Eye Epigenome](https://epigenome.wustl.edu/EyeEpigenome/) | 156 | 26 | | | |
| [Heart Epigenome](https://epigenome.wustl.edu/HeartEpigenome/) | 144 | | | | |
| [SEAHORSE](https://epigenome.wustl.edu/seahorse/) | 597 | | | | |
| [MASLD](https://epigenome.wustl.edu/MASLD/) | 149 | | | | |
| [BICAN Basal Ganglia](https://basalganglia.epigenomes.net/?tab=tutorial) | 1,061 | see SPN | 57 | | 50 |
| SPN Epigenome | 36 | 36 | | | |
| [Comparative Brain Epigenome](https://epigenome.wustl.edu/BrainComparativeEpigenome/) | 100 | 100 | 100 | 100 | |
| [4DN](https://data.4dnucleome.org/) cerebellar granule neurons via [IGV](https://github.com/igvteam/igv-data/blob/main/data/4dn/4dn_GRCm38_tracks.txt) | | 18 | | | |

- The 16 hub files list 5,597 tracks across 5,561 distinct data URLs. Both SPN hubs use the public BICAN S3 files for nine cell groups with RNA and three histone marks. The 36 human SPN signals also appear in the full BICAN atlas. All mouse BICAN tracks are SPN, so one mouse listing covers both.
- Keep each marmoset assembly separate. The BICAN atlas and comparative brain project use different coordinates.
- TaRGET-II includes ATAC, ChIP, RNA, WGBS and RRBS. The earlier mouse TaRGET hub remains available. The 4DN supplement adds eight Hi-C and ten signal files absent from both prior mouse 4DN listings.
- Four SEAHORSE files returned HTTP 404 and are omitted. Check `CA2-CA3_O2.bw` and `DG_O2.bw` under both `atac_bulk_bw/` and `rna_bulk_bw/` for ages 80–100 on the next refresh.

The initial import checked all listed file and index paths. The TaRGET check used its public S3 inventory plus sample byte ranges for each assay. The other projects used cross-origin byte-range requests. The offline build checks JSON structure. Recheck upstream hosting when refreshing the data.
