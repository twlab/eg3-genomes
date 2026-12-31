"""Offline checks for the ordered HPRC assignments and the optional refresh."""
import json
import runpy
import unittest
from pathlib import Path

tool = runpy.run_path(str(Path(__file__).with_name("hprc-release2.py")))
verified = tool["VERIFIED"]
catalog = json.loads(tool["HUB"].read_text(encoding="utf-8"))["hprcRelease2"]


class HprcRelease2(unittest.TestCase):
    def setUp(self):
        self.files = {}
        self.rows = ["sample_id,haplotype,genbank_accession,assembly_name,assembly_fai"]
        self.samples = ["sample_id\tpopulation_abbreviation"]
        self.ucsc = []
        for sample, pair in catalog.items():
            self.samples.append(sample + "\t" + pair.get("population", "N/A"))
            for phase, tag in [(1, "pat"), (2, "mat")]:
                accession = pair[f"hap{phase}"]
                self.ucsc.append("genome=" + accession)
                name = f"{sample}_{tag}_hprc_r2_v1.1.0"
                path = f"working/HPRC/{sample}/assemblies/release2/{name}.fa.gz.fai"
                self.rows.append(f"{sample},{phase},{accession},{name},s3://human-pangenomics/{path}")
                if sample in verified:
                    count = verified[sample][phase - 1][1]
                    sizes = [f"CM{i}.1\t{1000 + i}" for i in range(count)]
                    self.files[name + ".fa.gz.fai"] = "\n".join(
                        f"{sample}#{phase}#{entry}\t10\t60\t61" for entry in sizes)
                    self.files[accession + ".chrom.sizes.txt"] = "\n".join(reversed(sizes))

    def refresh(self):
        return tool["build_pairs"]("\n".join(self.rows), "\n".join(self.samples),
                                   "\n".join(self.ucsc), catalog,
                                   lambda url: self.files[url.split("/")[-1]])

    def swap(self, sample):
        pair = catalog[sample]
        for phase in (1, 2):
            i = next(i for i, row in enumerate(self.rows) if row.startswith(f"{sample},{phase},"))
            self.rows[i] = self.rows[i].replace(pair[f"hap{phase}"], pair[f"hap{3 - phase}"])

    def test_catalog_and_both_manifest_orders(self):
        self.assertEqual(len(catalog), 232)
        for sample, ((first, _), (second, _)) in verified.items():
            self.assertEqual([catalog[sample]["hap1"], catalog[sample]["hap2"]], [first, second])
        self.assertEqual(self.refresh(), catalog)
        for sample in verified:
            self.swap(sample)
        self.assertEqual(self.refresh(), catalog)

    def test_unreviewed_phase_change_fails_even_with_same_accession_set(self):
        self.swap("HG00438")
        with self.assertRaisesRegex(ValueError, "HG00438"):
            self.refresh()

    def test_unknown_release_or_accession_requires_review(self):
        self.rows = [row.replace("HG01978_pat_hprc_r2_v1.1.0", "HG01978_pat_hprc_r2_v1.2.0")
                     for row in self.rows]
        with self.assertRaisesRegex(ValueError, "Unreviewed assembly"):
            self.refresh()
        self.rows = [row.replace("GCA_018472865.2", "GCA_018472865.3") for row in self.rows]
        self.ucsc = [row.replace("GCA_018472865.2", "GCA_018472865.3") for row in self.ucsc]
        with self.assertRaisesRegex(ValueError, "Unreviewed R2 accessions"):
            self.refresh()

    def test_wrong_prefix_version_length_duplicate_or_truncation_fails(self):
        name = "HG01978_pat_hprc_r2_v1.1.0.fa.gz.fai"
        original = self.files[name]
        for bad in [original.replace("#1#", "#2#"), original.replace("CM0.1", "CM0.2"),
                    original.replace("\t1000", "\t1001"), original + "\n" + original,
                    original.split("\n", 1)[1]]:
            self.files[name] = bad
            with self.assertRaises(ValueError):
                self.refresh()


if __name__ == "__main__":
    unittest.main()
