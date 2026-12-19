"""Rebuild the pinned HPRC R2 sample pairs in the GenArk hub from public metadata."""
import csv
import io
import json
import re
from pathlib import Path
from urllib.request import urlopen

RELEASE = ("https://raw.githubusercontent.com/human-pangenomics/hprc_intermediate_assembly/"
           "main/data_tables/assemblies_release2_v1.0.index.csv")
SAMPLES = "https://epigenome.humanpangenome.org/data/samples.tsv"
UCSC = "https://hgdownload.soe.ucsc.edu/hubs/HPRC/index.html"
HUB = Path(__file__).resolve().parents[1] / "source/hubs/genark.json"


def read(url):
    with urlopen(url, timeout=30) as response:
        return response.read().decode("utf-8")


def build_pairs(release, samples, ucsc):
    # Pair by the release manifest, including its corrections for HG01978,
    # HG02257 and HG03516. UCSC display names can use an alias or an old phase.
    pairs = {}
    seen = set()
    for row in csv.DictReader(io.StringIO(release)):
        sample = row["sample_id"]
        if sample in ("GRCh38", "CHM13") and row["haplotype"] == "0":
            continue
        phase = row["haplotype"]
        accession = row["genbank_accession"]
        if (not re.fullmatch(r"(HG|NA)[0-9]+", sample) or phase not in ("1", "2")
                or not re.fullmatch(r"GCA_[0-9]{9}\.[1-9][0-9]*", accession)):
            raise ValueError("Unexpected assembly for " + sample)
        pair = pairs.setdefault(sample, {})
        if "hap" + phase in pair or accession in seen:
            raise ValueError("Duplicate haplotype or accession for " + sample)
        pair["hap" + phase] = accession
        seen.add(accession)
    ids = set(re.findall(r"genome=(GCA_[0-9]{9}\.[0-9]+)\b", ucsc))
    if len(pairs) != 232 or len(seen) != 464 or seen != ids:
        raise ValueError("Check R2 membership and versioned UCSC accessions before updating")

    populations = {}
    for row in csv.DictReader(io.StringIO(samples), delimiter="\t"):
        sample = row["sample_id"]
        code = row["population_abbreviation"]
        if sample in populations or not re.fullmatch(r"[A-Z]{3}|N/A", code):
            raise ValueError("Check sample or population code for " + sample)
        populations[sample] = code
    if pairs.keys() != populations.keys():
        raise ValueError("Portal samples and R2 assemblies differ")
    result = {}
    for sample, pair in sorted(pairs.items()):
        result[sample] = {"hap1": pair["hap1"], "hap2": pair["hap2"]}
        if populations[sample] != "N/A":
            result[sample]["population"] = populations[sample]
    return result


if __name__ == "__main__":
    hub = json.loads(HUB.read_text(encoding="utf-8"))
    hub["hprcRelease2"] = build_pairs(read(RELEASE), read(SAMPLES), read(UCSC))
    HUB.write_text(json.dumps(hub, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Updated 232 HPRC sample pairs. Review the diff and run node tools/build.mjs.")
