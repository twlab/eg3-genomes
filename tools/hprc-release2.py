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

# HPRC hprc_intermediate_assembly#22. In the v1.1.0 files the FASTA index
# for each phase matches the following accession and number of contigs.
VERIFIED = {
    "HG01978": (("GCA_018472865.2", 97), ("GCA_018472845.2", 83)),
    "HG02257": (("GCA_018466845.2", 113), ("GCA_018466835.2", 79)),
    "HG03516": (("GCA_018469425.2", 74), ("GCA_018469415.2", 72)),
}


def read(url):
    with urlopen(url, timeout=30) as response:
        return response.read().decode("utf-8")


def contigs(text, prefix=""):
    """Keep exact versioned names and lengths, removing only a verified PanSN prefix."""
    result = {}
    for line in text.splitlines():
        fields = line.split("\t")
        if len(fields) < 2 or not fields[0].startswith(prefix):
            raise ValueError("Unexpected sequence entry for " + prefix)
        name = fields[0][len(prefix):]
        size = int(fields[1])
        if not name or name in result or size <= 0:
            raise ValueError("Invalid or duplicate contig " + name)
        result[name] = size
    return result


def verify_pair(sample, rows, fetch):
    expected = VERIFIED[sample]
    ids = [accession for accession, _ in expected]
    listed = [rows[key]["genbank_accession"] for key in ("hap1", "hap2")]
    if listed != ids and listed != ids[::-1]:
        raise ValueError("Unreviewed R2 accessions for " + sample)
    for phase, (accession, count) in enumerate(expected, 1):
        row = rows["hap" + str(phase)]
        name = sample + ("_pat" if phase == 1 else "_mat") + "_hprc_r2_v1.1.0"
        path = f"working/HPRC/{sample}/assemblies/release2/{name}.fa.gz.fai"
        if row["assembly_name"] != name or row["assembly_fai"] != "s3://human-pangenomics/" + path:
            raise ValueError("Unreviewed assembly for " + name)
        fai = fetch("https://human-pangenomics.s3.us-west-2.amazonaws.com/" + path)
        base = f"GCA/{accession[4:7]}/{accession[7:10]}/{accession[10:13]}/{accession}"
        sizes = fetch(f"https://hgdownload.soe.ucsc.edu/hubs/{base}/{accession}.chrom.sizes.txt")
        dictionary = contigs(fai, f"{sample}#{phase}#")
        if len(dictionary) != count or dictionary != contigs(sizes):
            raise ValueError(f"Sequence names or lengths differ for {name} and {accession}")
    return dict(zip(("hap1", "hap2"), ids))


def build_pairs(release, samples, ucsc, reviewed, fetch=read):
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
        pair["hap" + phase] = row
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
    for sample, rows in sorted(pairs.items()):
        if sample in VERIFIED:
            pair = verify_pair(sample, rows, fetch)
        else:
            pair = {key: row["genbank_accession"] for key, row in rows.items()}
        # A set comparison alone cannot catch a phase or donor swap.
        if any(reviewed.get(sample, {}).get(key) != value for key, value in pair.items()):
            raise ValueError("Review changed R2 assignment before refreshing " + sample)
        result[sample] = {"hap1": pair["hap1"], "hap2": pair["hap2"]}
        if populations[sample] != "N/A":
            result[sample]["population"] = populations[sample]
    return result


if __name__ == "__main__":
    hub = json.loads(HUB.read_text(encoding="utf-8"))
    hub["hprcRelease2"] = build_pairs(read(RELEASE), read(SAMPLES), read(UCSC), hub["hprcRelease2"])
    HUB.write_text(json.dumps(hub, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Updated 232 HPRC sample pairs. Review the diff and run node tools/build.mjs.")
