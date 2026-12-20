# Primate and livestock gene annotations

Open **Regions** and choose a gene search tab. The first file tab loads its name index in the background. When two gene tracks open, both are drawn immediately and the second name index waits until you select its tab. Use the transcript ID directly to find a specific isoform.

The files package the same releases as the original gene service. To compare them, choose **Reference genes** for search or add the original track from **Tracks → Annotation Tracks → Genes**. Saved sessions keep the tracks they used before the change.

## Nonhuman primates

| Assembly | Collection | File rows | Searchable rows | Try this search | Transcript |
| --- | --- | ---: | ---: | --- | --- |
| [panTro6](../source/assemblies/panTro6) · Chimpanzee | RefSeq | 2,829 | 2,765 | `ADARB1` | `NM_001161795` |
| [panTro5](../source/assemblies/panTro5) · Chimpanzee | RefSeq | 2,923 | 2,757 | `ADARB1` | `NM_001161793` |
| [panTro4](../source/assemblies/panTro4) · Chimpanzee | RefSeq | 2,855 | 2,775 | `ADARB1` | `NM_001128632` |
| [panTro4](../source/assemblies/panTro4) · Chimpanzee | Ensembl | 29,160 | 27,986 | `ENSPTRG00000013997.5` | `ENSPTRT00000047975.3` |
| [nomLeu3](../source/assemblies/nomLeu3) · Gibbon | Ensembl | 47,559 | 46,243 | `ENSNLEG00000009466.2` | `ENSNLET00000012076.2` |
| [papAnu2](../source/assemblies/papAnu2) · Baboon | Ensembl | 31,071 | 29,680 | `ENSPANG00000010775.2` | `ENSPANT00000007336.1` |
| [rheMac10](../source/assemblies/rheMac10) · Rhesus macaque | RefSeq | 6,455 | 6,417 | `VEGFA` | `NM_001278384` |
| [rheMac10](../source/assemblies/rheMac10) · Rhesus macaque | NCBI | 86,732 | 85,636 | `VEGFA` | `NM_001278384.1` |
| [rheMac8](../source/assemblies/rheMac8) · Rhesus macaque | RefSeq | 6,485 | 6,397 | `VEGFA` | `NM_001278385` |
| [rheMac3](../source/assemblies/rheMac3) · Rhesus macaque | RefSeq | 6,662 | 6,412 | `VEGFA` | `NM_001278437` |
| [calJac4](../source/assemblies/calJac4) · Marmoset | NCBI | 107,273 | 106,345 | `TP53` | `XM_035299886.1` |
| [calJac3](../source/assemblies/calJac3) · Marmoset | NCBI | 58,109 | 55,444 | `TP53` | `XM_017972329.1` |
| [calJac3](../source/assemblies/calJac3) · Marmoset | Ensembl | 55,116 | 53,427 | `ENSCJAG00000014978.2` | `ENSCJAT00000029171.2` |

Some Ensembl releases use gene IDs in the symbol column. On panTro4, try `ADARB1` on the RefSeq tab and `ENSPTRG00000013997.5` on the Ensembl tab to compare models at the same locus.

The two rheMac10 collections give different starts for **VEGFA**. RefSeq `NM_001278384` displays at `chr4:125542857-125559420`. NCBI `NM_001278384.1` displays at `chr4:125542856-125559420`. The one-base difference is present in the source records and both service responses. Each file preserves its own coordinates.

## Livestock

| Assembly | Collection | File rows | Searchable rows | Try this search | Transcript |
| --- | --- | ---: | ---: | --- | --- |
| [bosTau8](../source/assemblies/bosTau8) · Cattle | RefSeq | 14,659 | 14,640 | `VEGFA` | `NM_174216` |
| [oviAri4](../source/assemblies/oviAri4) · Sheep | RefSeq | 1,022 | 1,002 | `VEGFA` | `NM_001025110` |
| [oviAri4](../source/assemblies/oviAri4) · Sheep | NCBI | 49,730 | 48,938 | `VEGFA` | `NM_001025110.1` |
| [susScr11](../source/assemblies/susScr11) · Pig | RefSeq | 4,614 | 4,552 | `VEGFA` | `NM_214084` |
| [susScr11](../source/assemblies/susScr11) · Pig | NCBI | 77,708 | 75,529 | `VEGFA` | `NM_214084.1` |
| [susScr3](../source/assemblies/susScr3) · Pig | RefSeq | 5,345 | 4,757 | `VEGFA` | `NM_214084` |
| [susScr3](../source/assemblies/susScr3) · Pig | NCBI | 66,084 | 61,377 | `VEGFA` | `NM_214084.1` |
| [galGal6](../source/assemblies/galGal6) · Chicken | RefSeq | 7,356 | 7,326 | `VEGFA` | `NM_205042` |
| [galGal5](../source/assemblies/galGal5) · Chicken | RefSeq | 7,724 | 7,319 | `VEGFA` | `NM_205042` |

On susScr11 and susScr3, try `VEGFA` and compare the results. The same RefSeq transcript `NM_214084` begins at position 38,747,098 on susScr11 and 44,460,526 on susScr3. The assembly determines the expected position.

GRCg7b and GRCg7w keep their service tracks. The archived inputs contain 142 and 134 transcripts respectively with at least one zero-width exon. Check the original annotation boundaries before preparing replacement files for these assemblies.

## Verification and reuse

The [release record](refbed-primates-livestock-r1.json) includes the builder revision, input names, file URLs, SHA-256 hashes, query times and expected display intervals. Display coordinates use a one-based inclusive interval. The refBed rows use zero-based, half-open intervals.

- All 677,471 original rows passed BGZF and Tabix readback.
- The 657,724 rows on configured chromosomes matched all 12 fields and duplicate counts across 635 region requests. Every one was found in the file index by both the symbol column and the transcript ID.
- The remaining 19,747 rows are on scaffolds outside the catalog. The data and coordinate indexes retain these rows. They are excluded from name search and the service comparison.

For another release, use the [refBed publishing instructions](refbed-releases.md#publishing-another-release) with the matching assembly's `chromosomes.json` and the `--catalog-search-only` option. Review the unmatched contigs before publishing. The catalog workflow deploys the assembly definitions. Upload and verify the three files for each collection separately before changing their URLs.
