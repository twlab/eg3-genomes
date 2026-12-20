# Searchable gene annotation releases

## First release for sacCer3 and hg38

The catalog adds file-backed copies of three existing service collections. In **Regions**, select a search tab to use that collection even when its track is hidden. In **Tracks → Annotation Tracks**, choose the same label to draw the models.

| Assembly and collection | Source file | Transcripts | Loci | When it loads |
| --- | --- | ---: | ---: | --- |
| [sacCer3](../source/assemblies/sacCer3/annotationTracks.json) · SGD (file) | `sgdGene_load` | 6,692 | 6,692 | First search index and default gene track |
| sacCer3 · RefSeq (file) | `ncbiRefSeq_load` | 6,125 | 6,125 | On selection |
| [hg38](../source/assemblies/hg38/annotationTracks.json) · MANE v1.0 (file) | `mane_select_v1.0.hg38.refbed` | 19,120 | 19,062 | On selection |

The original menu entries and **Reference genes** remain available. A saved yeast track named `sgdGene` still uses the original service. Fresh yeast views use `sgdGene_refBed` and keep the ruler. This first release left hg38 defaults unchanged. The later [human release](#human-assemblies) moves the three visible tracks to files and keeps GENCODE v50 first for search.

### How to check the release

- In sacCer3, search SGD for `ACT1` or `YFL039C`. Both should open the same transcript at `chrVI:53260-54696`. Switch to RefSeq for `NM_001179927.1`. Search RefSeq for `CRF1` to see separate matches on chromosomes IV and XIV.
- In hg38, search the MANE file for `LMNA`. Both transcripts should appear. The v1.0 source includes 19,062 MANE Select and 58 MANE Plus Clinical records. The index recognizes Ensembl and NCBI IDs from the original metadata. In a browser with [the updated transcript ordering](https://github.com/twlab/eg3/pull/203), `ENST00000677389.1` puts `NM_005572.4` first and `NP_733821.1` puts `NM_170707.4` first.
- Confirm that other file indexes wait until a tab is selected. A fresh yeast view can draw and search these files without contacting the gene service. Other features, including **Reference genes**, old tracks and bulk gene lookup, still use it.

### Provenance and verification

The [verification record](refbed-r1.json) includes the source checksums, builder version, file URLs, SHA-256 hashes and per-chromosome comparisons. The original inputs were the tab-separated import files from the legacy backend's `genomeData/<assembly>/` directories. The `r1` folder identifies the first file packaging of those collections. It does not indicate a new biological annotation release.

We compared every source row, BGZF record and Tabix readback with the corresponding public gene service response. The comparison used the full length of each configured chromosome, including the empty MANE result for chrM. It preserved duplicates and compared all 12 fields, including descriptions. Across 59 requests, all 31,937 records matched. This covers the listed chromosomes at the recorded times. It does not establish service search ranking or coverage of other contigs.

## Five more file-backed defaults

New views open one indexed refBed track in the previous gene track's position. That file also supplies the first search tab. To compare with the original collection, select **Reference genes** for search or add the original gene track from **Tracks → Annotation Tracks**. Existing sessions retain their selected tracks.

| Assembly | Track | Records | Test search | Expected transcript and displayed interval |
| --- | --- | ---: | --- | --- |
| [ce11](../source/assemblies/ce11) | RefSeq (file) | 54,041 | `unc-52` | `NM_064646` among 17 isoforms · `chrII:14661646-14666852` |
| [b_chiifu_v3](../source/assemblies/b_chiifu_v3) | Brapa (file) | 45,595 | `BraA01g002390.3C` | Same ID · `A01:1187517-1190142` |
| [gorGor3](../source/assemblies/gorGor3) | Ensembl (file) | 35,410 | `ENSGGOG00000014613.2` | `ENSGGOT00000032281.1` · `chr6:52363258-52392210` |
| [Creinhardtii5.6](../source/assemblies/Creinhardtii5.6) | Phytozome (file) | 19,228 | `Cre01.g000200.t1.1` | Same ID, minus strand · `chr1:46554-51525` |
| [Pfal3D7](../source/assemblies/Pfal3D7) | PlasmoDB 9.0 (file) | 5,675 | `ARP1` | `PF3D7_0103800` · `chr1:169080-171273` |

The [verification record](refbed-models-r1.json) identifies the inputs, build tools, hashes and query times. All 159,949 records matched across 101 region requests covering the 73 configured chromosomes. The check compared all 12 fields and preserved the number of occurrences of each row. Some ce11 IDs occur more than once, so counting unique IDs would undercount transcripts. The file index found each record by symbol and transcript ID. Search ordering can differ from the service.

For Chlamydomonas, 9,201 minus-strand records list exon pairs in descending order. The [release tools](https://github.com/twlab/eg3/tree/2d19304c4060459a7686549b2b25e9304349f16f/scripts) validate paired bounds while keeping the original field order. Keep `Creinhardtii5.6` in assembly URLs, sessions and file tracks. The older gene service expects `Creinhardtii506`, specified in the service track's `apiConfig.genome`. Deploy a browser with [EG3 #204](https://github.com/twlab/eg3/pull/204) for the Chlamydomonas **Reference genes** tab and saved service tracks. Earlier builds can use the new file track and its search index.

## Mouse and rat

The original track order is preserved. New views use RefSeq for the first search tab. On mm10 and mm39 the second gene track also opens, and its search index loads when you select that tab. GENCODE M19 basic stays optional. To search the service, choose **Reference genes**. The original tracks remain available under **Tracks → Annotation Tracks** and in saved sessions.

| Assembly | Collection | File rows | Searchable rows | Example transcript |
| --- | --- | ---: | ---: | --- |
| [mm9](../source/assemblies/mm9) | RefSeq | 43,124 | 42,924 | `NM_001127233` |
| [mm10](../source/assemblies/mm10) | RefSeq | 42,586 | 42,494 | `NM_011640` |
| mm10 | GENCODE M25 | 128,088 | 127,995 | `ENSMUST00000108658.9` |
| mm10 | GENCODE M19 basic | 79,177 | 79,177 | `ENSMUST00000171247.7` |
| [mm39](../source/assemblies/mm39) | RefSeq | 47,741 | 47,698 | `NM_001127233` |
| mm39 | GENCODE M28 | 127,843 | 127,785 | `ENSMUST00000108658.10` |
| [rn6](../source/assemblies/rn6) | RefSeq | 18,934 | 18,859 | `NM_030989` |

Try `Trp53` on mm10 and compare the isoforms across all three file tabs. On rn6 use `Tp53`. The same transcript ID can have different positions on different assemblies. For example, `NM_001127233` is at `chr11:69393861-69405375` on mm9 and `chr11:69471185-69482699` on mm39.

### Why some rows are outside search

The source files include 561 rows on scaffolds absent from the four chromosome lists. All 487,493 rows are in the data and Tabix files. The name indexes contain only loci on configured chromosomes so unavailable scaffolds cannot displace useful autocomplete results. All 486,932 searchable rows matched the service across 246 region queries, including duplicate counts and all 12 fields. See the [verification record](refbed-rodents-r1.json) for source hashes, query times, coverage and per-file totals.

To reproduce a package, use the [versioned tools](https://github.com/twlab/eg3/tree/df371950e325a4201c70eac80ff238a1cb4f814b/scripts) and the matching assembly's `chromosomes.json`. For example, the mm10 RefSeq command is

```sh
python prepare_refbed_release.py MM10_RefSeq_Gene.bed release/refGene.refbed.gz \
  --chromosomes chromosomes.json --catalog-search-only
```

Review `unmatchedContigs` before publishing. This option uses exact names. If an assembly adds scaffolds, rebuild the search index and review the new loci before updating the URL.

## Nonhuman primates and livestock

See [primate and livestock annotations](refbed-primates-livestock.md) for all 22 collections across 16 assemblies. The tables include search terms and transcript IDs for every file, plus examples of comparing the same locus across releases.

## Frog and zebrafish

Fresh views use RefSeq as the first gene search tab. On xenTro10 and danRer10 a second gene track also opens. Its name index loads when you select its tab. The original service tracks are still available in **Tracks → Annotation Tracks → Genes** and in older sessions. Choose **Reference genes** to search the service.

| Assembly | Collection | File rows | Searchable rows | Search | Select this transcript | Displayed interval |
| --- | --- | ---: | ---: | --- | --- | --- |
| [xenTro10](../source/assemblies/xenTro10) | RefSeq | 8,952 | 8,937 | `pax6` | `NM_001006762` | `chr4:19055577-19079143` |
| xenTro10 | NCBI | 50,570 | 50,487 | `pax6` | `XM_031900005.1` | `chr4:19055212-19079444` |
| [danRer11](../source/assemblies/danRer11) | RefSeq | 65,219 | 54,106 | `tp53` | `NM_001271820.1` | `chr5:24086227-24097805` |
| [danRer10](../source/assemblies/danRer10) | RefSeq | 16,788 | 16,788 | `tp53` | `NM_001271820` | `chr5:23582427-23593999` |
| danRer10 | Ensembl 91 | 61,963 | 61,963 | `tp53` | `ENSDART00000051549` | `chr5:23582427-23593997` |

### Mitochondrial genes on danRer10

In **Regions**, select **Ensembl 91 (file)**, search for `mt-co1` and choose `ENSDART00000093606`. Click the transcript in the track. Its detail panel should show `chrM:6425-7975` and a length of 1,551 bp. The original RefSeq collection has no records on this chromosome.

The Ensembl 91 refBed input and service use `chrMT` for 37 records. EG3 uses `chrM`. All 16,596 bases in the [Ensembl 91 mitochondrial FASTA](https://ftp.ensembl.org/pub/release-91/fasta/danio_rerio/dna/Danio_rerio.GRCz10.dna.chromosome.MT.fa.gz) matched the sequence for `chrM` in the [danRer10 browser reference](https://vizhub.wustl.edu/public/danRer10/danRer10.2bit) after uppercasing. The service returned no Ensembl records under `chrM`.

Only the first column of those 37 records changed. The coordinate index, name index and data file all use `chrM`. To reproduce the change with the [release tools](https://github.com/twlab/eg3/tree/662e1f253e20823ea4bf54926eb494021e375775/scripts), use the original input and the [danRer10 chromosome list](../source/assemblies/danRer10/chromosomes.json).

```sh
python prepare_refbed_release.py Danio_rerio.GRCz10.91.chr_Gene.bed release/Ensembl_GRCz10_91.refbed.gz \
  --chromosomes chromosomes.json --rename-contig chrMT=chrM --catalog-search-only
```

### Coverage

The [verification report](refbed-frog-zebrafish-r1.json) records file hashes, search examples, the chromosome mapping and sequence comparison. All 203,492 input rows were read back from BGZF and Tabix, accounting for the rename. Of these, 192,281 rows matched the service across 2,190 regional queries covering every configured chromosome and scaffold, with one additional check for a conflicting `chrM` entry. All 12 fields and duplicate counts were checked. The other 11,211 rows are on scaffolds outside the chromosome lists. They remain in the data and coordinate indexes and are excluded from autocomplete and the service comparison.

## Dog, rat and fly

Open **Regions** and select the indicated file tab. Search for the symbol, then choose a transcript to jump to its interval. To return to the service, use **Reference genes** for search or **Tracks → Annotation Tracks → Genes** for display. Older sessions retain their tracks.

| Assembly | File tab | Search | Transcript | Displayed interval | Searchable rows |
| --- | --- | --- | --- | --- | ---: |
| [canFam6](../source/assemblies/canFam6) | NCBI | `EGFR` | `XM_038453716.1` | `chr18:5693578-5890886` | 93,771 |
| [rn7](../source/assemblies/rn7) | RefSeq | `Tp53` | `NM_030989` | `chr10:54300096-54311525` | 18,553 |
| rn7 | NCBI | `Tp53` | `NM_030989.3` | `chr10:54300096-54311525` | 98,865 |
| [dm6](../source/assemblies/dm6) | RefSeq | `Adh` | `NM_001032098` | `chr2L:14615552-14618902` | 36,153 |

On rn7 both tracks open. RefSeq is the first tab and shows one `Tp53` isoform. Selecting **NCBI (file)** loads its name index and shows five. The two transcripts above share coordinates, so use their IDs to tell them apart.

### Coverage and provenance

The dog and rat files are snapshots of the v3 gene service on the chromosomes listed for each assembly. These inputs cover 40 dog and 23 rat chromosomes. To reproduce the snapshot, query each listed chromosome in 40 Mb windows and keep each transcript in the window containing its start. Preserve duplicates and all 12 refBed fields. We repeated the queries using windows based on transcript counts and matched all 211,189 rows. Scaffolds outside the two chromosome lists were outside the export.

The fly file preserves the original `refGene_load` data. Of 36,294 rows, 141 are on unlisted scaffolds and remain in the data and Tabix index only. Two transcripts, `NM_140439` and `NM_001274904`, use the original [FlyBase symbol `nan`](https://flybase.org/reports/FBgn0036414.html) for nanchung. The service returns the string `NaN` for both. Only those two symbol spellings differed. Search for `nan` or `NaN` in **RefSeq (file)** to find both at `chr3L:14186249-14189648`.

The [verification report](refbed-dog-rat-fly-r1.json) includes the input and output hashes, service read times, exact match counts and the two case differences. Its `serviceRowsSha256` uses the service spelling, while `catalogRowsSha256` uses the file spelling.

## Human assemblies

On hg38 the visible tracks are RefSeq, GENCODE v47 and MANE v1.4 in that order. **Regions** still starts on **GENCODE v50**. Choose a different tab to load that collection’s name index. The old MANE v1.0 file and the service entries remain available. On hg19 the first tab is RefSeq. On CHM13 v2.0 it is GENCODE v35.

### Try TP53

Open the assembly, select the indicated file tab in **Regions**, search for `TP53` and choose the transcript. Positions below use one-based inclusive coordinates. The same RefSeq accession leads to different intervals on hg19 and hg38.

| Assembly | File tab | Transcript | Displayed interval | Searchable rows |
| --- | --- | --- | --- | ---: |
| [hg38](../source/assemblies/hg38) | RefSeq | `NM_000546` | `chr17:7668421-7687490` | 78,363 |
| hg38 | GENCODE v47 | `ENST00000269305.9` | `chr17:7668421-7687490` | 370,451 |
| hg38 | MANE v1.4 | `ENST00000269305.9` | `chr17:7668421-7687490` | 19,342 |
| [hg19](../source/assemblies/hg19) | RefSeq | `NM_000546` | `chr17:7571720-7590868` | 68,957 |
| hg19 | GENCODE v47 | `ENST00000269305.9_9` | `chr17:7571739-7590808` | 366,473 |
| [CHM13 v2.0](../source/assemblies/t2t-chm13-v2.0) | GENCODE v35 | `TP53-201` | `chr17:7572544-7591594` | 234,903 |

### MANE identifiers

On hg38 choose **MANE v1.4 (file)**. Searching for the RefSeq transcript `NM_000546.6`, the RefSeq protein `NP_000537.3` or the Ensembl protein `ENSP00000269305.4` brings up `ENST00000269305.9`. The collection contains 19,276 MANE Select and 66 MANE Plus Clinical rows.

The index uses structured identifiers from column 12. In 2,612 rows, the free-text description cites a different RefSeq accession or version from the structured NCBI ID. The original descriptions are preserved. Use the structured fields for transcript and protein links.

### What the files cover

- The historical hg19 RefSeq and CHM13 v2.0 inputs matched the service on all configured chromosomes. Another 3,193 hg19 RefSeq rows on unlisted scaffolds remain in the data and coordinate index only.
- The archived hg38 RefSeq differed from the live track in both coordinates and content. We exported hg38 RefSeq, both GENCODE v47 collections and MANE v1.4 from the v3 service on the chromosomes in each assembly’s catalog. The export retained each transcript once at its start and checked records spanning adjacent windows.
- The [verification report](refbed-human-r1.json) records the 774 export windows and 463 comparison windows, input hashes, public file hashes and example queries. All 1,138,489 searchable rows matched the service across all 12 fields, including descriptions and duplicate counts. All 1,141,682 rows passed data and Tabix readback.
- CHM13 v1.1 was deferred after a chromosome 17 sample showed overlapping intervals in 634 of 1,076 records. See the [corrected exon models](#corrected-exon-models) for the subsequent CAT rebuild.

Older sessions keep their original tracks. To use the service in a fresh view, open **Tracks → Annotation Tracks → Genes** or choose **Reference genes** in **Regions**.

## Corrected exon models

These tracks use exon intervals and coding boundaries from the original GFF3 releases. Older sessions keep their service tracks. To compare a previous model, open **Tracks → Annotation Tracks → Genes** and add the service entry. **Reference genes** also queries that service.

### Search examples

In **Regions**, select the file tab, enter the search term and choose the indicated transcript. Chicken tracks retain the original Ensembl gene IDs as names. Coordinates here are one-based and inclusive.

| Assembly | File tab | Search | Transcript | Expected interval |
| --- | --- | --- | --- | --- |
| [CHM13 v1.1](../source/assemblies/t2t-chm13-v1.1) | CAT v4 | `TP53` | `CHM13_T0088755` | `chr17:7565929-7580699` |
| [GRCg7b](../source/assemblies/GRCg7b) | Ensembl 107 | `ENSGALG00010006633` | `ENSGALT00010015874` | `1:1557860-1582308` |
| [GRCg7w](../source/assemblies/GRCg7w) | Ensembl 107 | `ENSGALG00015008897` | `ENSGALT00015021446` | `8:61845-66266` |
| [araTha1](../source/assemblies/araTha1) | TAIR10 | `ARV1` | `AT1G01020.1` | `chr1:5928-8737` |
| araTha1 | TAIR10 | `PSBA` | `ATCG00020.1` | `chrCp:383-1444` |
| araTha1 | TAIR10 | `COX1` | `ATMG01360.1` | `chrMt:349830-351413` |

To inspect a one-base exon in Arabidopsis, search for `AT4G32470.2` and zoom to `chr4:15669995-15670045`. The exon at position 15,670,020 spans one base. The second isoform in the view has no exon there.

### What changed

- **CHM13 v1.1** uses all 229,154 CAT transcripts found in the service. The [original v4 GFF3](https://s3-us-west-2.amazonaws.com/human-pangenomics/T2T/CHM13/assemblies/annotation/chm13.draft_v1.1.gene_annotation.v4.gff3.gz) also contains 4,461 Liftoff transcripts outside this selection. The legacy converter combined coding segments and exons and marked the full transcript as coding. This rebuild keeps transcript spans unchanged, separates exons from coding segments and assigns an empty coding span when no CDS exists.
- **Chicken** uses the historical mRNA selection from Ensembl release 107 on catalog chromosomes. The original converter subtracted one from both GFF3 endpoints and used coding segments as exons. Each corrected transcript extends one base farther at its high-coordinate end, on either strand. The [GRCg7b source](https://ftp.ensembl.org/pub/release-107/gff3/gallus_gallus/Gallus_gallus.bGalGal1.mat.broiler.GRCg7b.107.gff3.gz) supplied 44,314 rows. The [GRCg7w source](https://ftp.ensembl.org/pub/release-107/gff3/gallus_gallus_gca016700215v2/Gallus_gallus_gca016700215v2.bGalGal1.pat.whiteleghornlayer.GRCg7w.107.gff3.gz) supplied 43,882 rows, including 5,882 present in the archive but missing from service reads on 7, 8, 9, W and Z.
- **Arabidopsis** uses all 35,386 historical mRNAs and the [TAIR10 gene features](https://www.arabidopsis.org/api/download-files/download?filePath=Genes%2FTAIR10_genome_release%2FTAIR10_gff3%2FTAIR10_GFF3_genes.gff). Transcript starts move one base earlier. The new file restores full exons, including untranslated sequence. Chloroplast and mitochondrial names map to `chrCp` and `chrMt`. All 154,478 chloroplast bases and 366,924 mitochondrial bases matched the respective EG3 references after uppercasing.

### Reproduce a corrected file

The [verification report](refbed-corrected-exons-r1.json) includes the source URLs and hashes, examples, legacy coverage and changes by field. The 252 regional service checks established which historical records were present. The corrected geometry was checked separately against an independent reconstruction from the GFF3. All 352,736 rows passed BGZF, Tabix, symbol, transcript and exon checks.

Use Python 3.9 or newer and the [rebuild tool](../tools/rebuild_exons.py) with the matching source linked above. The release file supplies the selected transcript IDs, labels, classes and descriptions. The tool reads all exon, CDS and transcript coordinates from the original GFF3. It pairs child features by parent ID, subtracts one from the start only, and rejects overlapping exons or CDS segments that cannot be displayed exactly with a single coding span.

For example, save the TAIR10 source as `TAIR10_GFF3_genes.gff` and the [TAIR10 release](https://washu-track-host.s3.amazonaws.com/public/araTha1/genes/r1/gene.refbed.gz) as `gene.refbed.gz`. From the catalog repository root, run

```sh
python3 tools/rebuild_exons.py araTha1 TAIR10_GFF3_genes.gff gene.refbed.gz rebuilt.refbed
gzip -dc gene.refbed.gz | cmp - rebuilt.refbed
python3 -B -m unittest discover -s tools -p 'test_rebuild_exons.py'
```

A successful comparison prints nothing. Use the release builder below with `rebuilt.refbed` and the matching assembly’s `chromosomes.json` to regenerate the data and indexes.

## Publishing another release

1. Follow the [refBed release guide](https://epgg.github.io/tracks/searchable-refbed#release) or use the [versioned tools](https://github.com/twlab/eg3/tree/662e1f253e20823ea4bf54926eb494021e375775/scripts). For example, run this with the scripts, source and matching assembly's `chromosomes.json` in your working directory.

   ```sh
   python prepare_refbed_release.py sgdGene_load release/sgdGene.refbed.gz \
     --chromosomes chromosomes.json
   ```

2. Keep the manifest. Review unmatched contigs and counts, then compare intervals, identifiers and metadata against the intended release. Upload the data and both indexes under a fresh release path on the track host. The catalog workflow only publishes the JSON definitions for these annotations. It does not upload refBed files.
3. Verify anonymous reads and checksums for all three files, HTTP 206 byte ranges and CORS from the browser origins. Add a unique track name, data URL and `options.searchIndex` to the assembly's `annotationTracks.json`. Set `indexUrl` explicitly for CSI. Menu order controls the first search tab. Only change `genome.json` when you intend to change the tracks drawn on startup.
4. Test a clean view and restore an older session. Merge the catalog change to publish. To roll back, revert the assembly edits and keep the versioned files available for saved sessions.
