"""Rebuild the curated ENCODE collections. Requires Python 3.9+, no packages.

Run manually, never during CI or in the browser. Use an empty input directory
outside the repository for a new snapshot (about 1 GB). Keep the inputs local.
The ENCODE manifest changes daily. Reuse a snapshot for reproducible builds.

    python3 tools/encode.py --download /tmp/encode-snapshot
    python3 tools/encode.py --offline /tmp/encode-snapshot --check

To update IGV metadata, pass --igv-ref with a reviewed igvteam/igv-data commit.
Review counts, update the pin below, then run node tools/build.mjs.
"""

import argparse
import gzip
import hashlib
import io
import json
import re
from collections import Counter
from pathlib import Path
from urllib.request import urlopen

ASSEMBLIES = Path(__file__).resolve().parents[1] / "source/assemblies"
IGV_REF = "f6ba365a4baab5fb9617ed282c00e4e8d126f9ab"
S3 = "https://encode-public.s3.amazonaws.com/"
GENOMES = {"hg38": "GRCh38", "hg19": "hg19", "mm10": "mm10", "mm9": "mm9",
           "dm6": "dm6", "ce11": "ce11"}
CATEGORIES = {"chip": ("signals.chip", "bigWig"), "signals": ("signals.other", "bigWig"),
              "hic": ("hic", "hic"), "other": ("other", "bigBed")}
IGV_HEADER = ("ID Assembly Biosample AssayType Target BioRep TechRep OutputType "
              "Format Lab HREF Accession Experiment").split()
DIRECTORY = re.compile(r"[0-9]{4}/(?:0[1-9]|1[0-2])/(?:0[1-9]|[12][0-9]|3[01])/"
                       r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")


def tables():
    for genome, assembly in GENOMES.items():
        for category, (suffix, fmt) in CATEGORIES.items():
            # IGV publishes no nonempty signal or Hi-C list for these builds.
            if genome in ("dm6", "ce11") and category in ("signals", "hic"):
                continue
            yield genome, category, fmt, f"{assembly}.{suffix}.txt.gz"


def download(cache, ref):
    if not re.fullmatch(r"[0-9a-f]{40}", ref):
        raise ValueError("Expected a full igvteam/igv-data commit SHA")
    cache.mkdir(parents=True, exist_ok=True)
    if any(cache.iterdir()):
        raise ValueError("Use an empty directory for the new snapshot")
    base = f"https://raw.githubusercontent.com/igvteam/igv-data/{ref}/data/encode/"
    sources = {name: base + name for _, _, _, name in tables()}
    sources["manifest.tsv"] = S3 + "encode_file_manifest.tsv"
    for name, url in sources.items():
        tmp = cache / (name + ".part")
        with urlopen(url, timeout=120) as response, tmp.open("xb") as out:
            while block := response.read(1024 * 1024):
                out.write(block)
            size = response.headers.get("Content-Length")
            if response.status != 200 or (size and int(size) != out.tell()):
                raise ValueError("Incomplete download of " + name)
        tmp.rename(cache / name)
    print("IGV metadata commit", ref)


def manifest(path):
    # Stream once. Index only the fields needed to validate each file. Do not
    # copy arbitrary URLs or alternate cloud credentials into the collections.
    files = {}
    digest = hashlib.sha256()
    with path.open("rb") as src:
        header = next(src)
        digest.update(header)
        fields = header.decode().strip().split("\t")
        indexes = [fields.index(k) for k in ("accession", "status", "file_format", "assembly",
                                            "cloud_metadata.url", "dataset", "file_size")]
        for number, line in enumerate(src, 2):
            digest.update(line)
            values = line.decode().rstrip("\r\n").split("\t")
            if len(values) != len(fields):
                raise ValueError(f"Invalid manifest row {number}")
            acc, status, fmt, db, url, dataset, size = (values[i] for i in indexes)
            if db not in GENOMES.values() or fmt not in ("bigBed", "bigWig", "hic"):
                continue
            if acc in files:
                raise ValueError("Ambiguous manifest accession " + acc)
            # Some older files have different extensions or compound suffixes.
            # Never synthesize a link that differs from the public object URL.
            folder = url.removeprefix(S3).rsplit("/", 1)[0]
            if (not DIRECTORY.fullmatch(folder) or url != f"{S3}{folder}/{acc}.{fmt}"
                    or not size.isdigit() or int(size) <= 0):
                folder = None
            files[acc] = (status, fmt, db, dataset, folder)
    print("ENCODE manifest SHA-256", digest.hexdigest())
    return files


def read_tracks(path, assembly, fmt, files, seen, excluded):
    with gzip.open(path, "rt", encoding="utf-8") as src:
        if src.readline().rstrip().split("\t") != IGV_HEADER:
            raise ValueError("Unexpected IGV header in " + path.name)
        for line in src:
            (dataset, db, sample, assay, target, bio, tech, output, kind, lab, href,
             acc, experiment) = (s.strip() for s in line.rstrip("\r\n").split("\t"))
            if kind != fmt:
                if fmt == "bigBed" and kind in ("tsv", "vcf", "bedpe"):
                    excluded["unsupported"] += 1
                    continue
                raise ValueError("Unexpected format in " + path.name)
            if (db != assembly or not re.fullmatch(r"ENCFF[A-Z0-9]{6}", acc)
                    or not re.fullmatch(r"ENCSR[A-Z0-9]{6}", experiment)
                    or dataset != f"/experiments/{experiment}/"
                    or href != f"/files/{acc}/@@download/{acc}.{fmt}"):
                raise ValueError("Unexpected IGV metadata for " + acc)
            if acc in seen:
                excluded["duplicate"] += 1
                continue
            seen.add(acc)
            if acc not in files:
                excluded["not_in_manifest"] += 1
                continue
            status, file_format, reference, study, folder = files[acc]
            if status != "released":
                excluded["not_released"] += 1
            elif (file_format, reference, study) != (fmt, assembly, dataset):
                excluded["mismatch"] += 1
            elif not folder:
                excluded["unusable_path"] += 1
            else:
                row = [acc, sample, assay, target, bio, tech, output, fmt, lab, experiment, folder]
                if any(re.search(r"[\x00-\x1f\x7f]", field) for field in row):
                    raise ValueError("Unexpected control character in " + acc)
                yield row


def pack(genome, category, rows):
    payload = {"genome": genome, "category": category, "rows": sorted(rows)}
    buf = io.BytesIO()
    # No path, source timestamp or local build time in the gzip header.
    with gzip.GzipFile(filename="", mode="wb", fileobj=buf, mtime=0, compresslevel=6) as dst:
        dst.write(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    return buf.getvalue()


def generate(cache, check):
    files = manifest(cache / "manifest.tsv")
    seen = set()
    excluded = Counter()
    catalogs = {}
    count = 0
    for genome, category, fmt, name in tables():
        rows = list(read_tracks(cache / name, GENOMES[genome], fmt, files, seen, excluded))
        print(f"{genome:5} {category:8} {len(rows):>7,}")
        if genome == "mm9" and category in ("chip", "other"):
            # Both are archived in full. New categories need the browser and
            # publisher allowlists updated together before we can add them.
            if rows:
                raise ValueError("Review newly released tracks in " + name)
            continue
        if not rows:
            raise ValueError("No released tracks for " + name)
        path = ASSEMBLIES / genome / "collections" / f"encode-{category}.json.gz"
        catalogs[path] = pack(genome, category, rows)
        count += len(rows)

    print(f"{count:,} tracks in {len(catalogs)} files. Excluded {dict(excluded)}")
    # Only write after every source has parsed. Never delete old files silently.
    existing = {p for g in GENOMES for p in (ASSEMBLIES / g / "collections").glob("encode-*.json.gz")}
    if existing - catalogs.keys():
        raise ValueError("Review obsolete collections before rebuilding")
    for path, content in catalogs.items():
        if path.exists() and path.read_bytes() == content:
            continue
        if check:
            raise ValueError("Missing or changed collection " + str(path))
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(content)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    source = cli.add_mutually_exclusive_group(required=True)
    source.add_argument("--offline", type=Path, help="read an existing snapshot without network access")
    source.add_argument("--download", type=Path, help="save a new public snapshot before generating")
    cli.add_argument("--igv-ref", default=IGV_REF, help="IGV data commit for a new download")
    cli.add_argument("--check", action="store_true", help="compare generated bytes without writing collections")
    args = cli.parse_args()
    if args.download:
        download(args.download, args.igv_ref)
    generate(args.offline or args.download, args.check)
