#!/usr/bin/env python3
"""Rebuild the exon models for the four pinned human, chicken and plant releases.

Use an original GFF3 and the matching file track as a transcript list and
metadata template. Coordinates come exclusively from the GFF3. See
docs/refbed-releases.md for the source URLs and an example.
"""
import argparse
import gzip
import hashlib
import os
import tempfile
from pathlib import Path

# SHA-256 of the source as distributed, and number of catalog transcripts.
RELEASES = {
    "t2t-chm13-v1.1": ("e85c6303fdc6ca2adf32204120fa8fbcc23b81a8783cadd24839c5d22ce66e1e", 229154),
    "GRCg7b": ("d388805ae6a96bef7709c39c1ee93d39396248071ac87a919b23280c9e2161c3", 44314),
    "GRCg7w": ("93c789278fca37a9caca03009973471504e0ecba3274f3038166f250162bd642", 43882),
    "araTha1": ("2fbeeb5e7a77296f3be51ec7f1cb7d790906a4e401d936fc85596da7b8c358be", 35386),
}


def open_text(path):
    with path.open("rb") as stream:
        opener = gzip.open if stream.read(2) == b"\x1f\x8b" else open
    return opener(path, "rt", encoding="utf-8")


def chromosome(assembly, name):
    if assembly == "araTha1":
        return {"chrc": "chrCp", "chrm": "chrMt", "chrcp": "chrCp",
                "chrmt": "chrMt"}.get(name.lower(), name.lower())
    return name


def geometry(span, exons, cds):
    start, end = span
    previous = start
    if not exons:
        raise ValueError("no exon records")
    for left, right in exons:
        if not previous <= left < right <= end:
            raise ValueError("invalid or overlapping exon")
        previous = right
    if not cds:
        return end, end
    low, high = cds[0][0], cds[-1][1]
    # A single refBed coding span must reproduce each original coding segment.
    clipped = [(max(left, low), min(right, high)) for left, right in exons
               if left < high and right > low]
    if clipped != cds:
        raise ValueError("CDS segments cannot be represented by one coding span")
    return low, high


def rebuild(assembly, template, source):
    models = {}
    for line in template:
        chrom, _, _, _, _, strand, symbol, tx, category, _, _, description = line.rstrip("\r\n").split("\t")
        if not tx or tx in models:
            raise ValueError(f"missing or duplicate transcript ID {tx!r}")
        if assembly == "t2t-chm13-v1.1" and not tx.startswith("CHM13_T"):
            raise ValueError(f"expected CAT transcript, received {tx}")
        models[tx] = (chromosome(assembly, chrom), strand, symbol, category, description, [], [])
    spans = {}
    parent_type = "transcript" if assembly == "t2t-chm13-v1.1" else "mRNA"
    for line in source:
        if line.startswith("#") or not line.strip():
            continue
        chrom, _, kind, left, right, _, strand, _, attributes = line.rstrip("\r\n").split("\t")
        if kind not in (parent_type, "CDS", "exon"):
            continue
        # GFF3 is one-based inclusive. Keep one-base intervals nonempty.
        pair = (int(left) - 1, int(right))
        attr = dict(item.split("=", 1) for item in attributes.split(";") if "=" in item)
        key = "ID" if kind == parent_type else "Parent"
        for name in attr[key].split(","):
            tx = name.removeprefix("transcript:")
            if tx not in models:
                continue  # Out-of-scope scaffolds, feature types and protein parents.
            ref, orientation, _, _, _, exons, cds = models[tx]
            if chromosome(assembly, chrom) != ref or strand != orientation:
                raise ValueError(f"chromosome or strand mismatch for {tx}")
            if kind == parent_type:
                if tx in spans:
                    raise ValueError(f"duplicate transcript {tx} in GFF3")
                spans[tx] = pair
            elif kind == "exon":
                exons.append(pair)
            else:
                cds.append(pair)
    for tx, (chrom, strand, symbol, category, desc, exons, cds) in models.items():
        if tx not in spans:
            raise ValueError(f"missing transcript {tx} in GFF3")
        exons.sort()
        try:
            low, high = geometry(spans[tx], exons, sorted(cds))
        except ValueError as exc:
            raise ValueError(f"{tx}: {exc}") from exc
        starts, ends = (",".join(map(str, column)) for column in zip(*exons))
        yield "\t".join(map(str, (chrom, *spans[tx], low, high, strand, symbol,
                                 tx, category, starts, ends, desc)))


def convert(assembly, source, template, output):
    if output.exists() or output.is_symlink():
        raise FileExistsError(f"{output} already exists")
    expected_hash, expected_rows = RELEASES[assembly]
    digest = hashlib.sha256()
    with source.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    if digest.hexdigest() != expected_hash:
        raise ValueError(f"unexpected GFF3 for {assembly}")
    with tempfile.TemporaryDirectory(dir=output.parent) as folder:
        tmp = Path(folder) / "genes.refbed"
        count = 0
        with open_text(source) as gff, open_text(template) as names, tmp.open("w", encoding="utf-8") as out:
            for line in rebuild(assembly, names, gff):
                out.write(line + "\n")
                count += 1
        if count != expected_rows:
            raise ValueError(f"expected {expected_rows} transcripts, got {count}")
        os.link(tmp, output)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("assembly", choices=RELEASES)
    cli.add_argument("gff3", type=Path)
    cli.add_argument("template", type=Path, help="matching refBed or refBed.gz")
    cli.add_argument("output", type=Path, help="new plain-text refBed")
    args = cli.parse_args()
    try:
        convert(args.assembly, args.gff3, args.template, args.output)
    except (OSError, ValueError) as error:
        cli.error(str(error))
