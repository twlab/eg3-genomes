# GenomeHub publisher

The standalone `genomehub.cjs` includes the EG3 data model, validators and third-party notices. The source is [twlab/eg3 at 73ee3139](https://github.com/twlab/eg3/tree/73ee31399d3a5f054603fb1153ac1a83877113aa/scripts/genomehub). The distributed copy removes the redundant `hgsid` parameter in two bundled UCSC Table Browser attribution links, as in the editable files.

To update the publisher, install the locked dependencies in a trusted EG3 checkout and run `node scripts/genomehub.mjs bundle /path/to/new-genomehub.cjs` with a new output path. Inspect the changes and notices, remove any legacy session parameters, then replace the local tool in a pull request. Check a full build and compare the catalog with the previous release. Keep the root license with the tool.

The optional [HPRC refresh](hprc-release2.py) uses only the Python 3 standard library. See [HPRC Pangenome](../README.md#hprc-pangenome) for the sources, checks and review process.

The [pilot list](genark-pilot.tsv) records the original import. Subsequent changes live under [source](../source). The list is optional and is never read by the build.
