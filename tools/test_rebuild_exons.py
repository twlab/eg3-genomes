import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from rebuild_exons import RELEASES, convert, geometry, rebuild


class RebuildTests(unittest.TestCase):
    def test_one_base_exon_and_utr_on_minus_strand(self):
        template = ["chrc\t3\t15\t4\t14\t-\tSymbol\tT\t\t4,10\t4,14\tDescription"]
        rows = [
            "ChrC\t.\tmRNA\t3\t15\t.\t-\t.\tID=T",
            "ChrC\t.\texon\t10\t15\t.\t-\t.\tParent=T",
            "ChrC\t.\tCDS\t10\t14\t.\t-\t.\tParent=T,T-Protein",
            "ChrC\t.\tCDS\t4\t4\t.\t-\t.\tParent=T,T-Protein",
            "ChrC\t.\texon\t4\t4\t.\t-\t.\tParent=T",
            "ChrC\t.\texon\t3\t3\t.\t-\t.\tParent=T",
        ]
        self.assertEqual(list(rebuild("araTha1", template, rows)),
                         ["chrCp\t2\t15\t3\t14\t-\tSymbol\tT\t\t2,3,9\t3,4,15\tDescription"])

    def test_ensembl_parent_not_file_order(self):
        template = ["1\t4\t19\t6\t18\t+\tG\tT\tcoding\t6\t18\t"]
        rows = [
            "1\t.\tCDS\t7\t19\t.\t+\t0\tParent=transcript:T",
            "1\t.\texon\t5\t20\t.\t+\t.\tParent=transcript:T",
            "1\t.\tmRNA\t5\t20\t.\t+\t.\tID=transcript:T",
        ]
        self.assertEqual(list(rebuild("GRCg7b", template, rows)),
                         ["1\t4\t20\t6\t19\t+\tG\tT\tcoding\t4\t20\t"])

    def test_noncoding_keeps_full_transcript_span(self):
        self.assertEqual(geometry((3, 20), [(3, 15)], []), (20, 20))

    def test_unrepresentable_cds_and_overlapping_exons_fail(self):
        with self.assertRaisesRegex(ValueError, "coding span"):
            geometry((0, 20), [(0, 20)], [(0, 3), (6, 20)])
        with self.assertRaisesRegex(ValueError, "overlapping"):
            geometry((0, 20), [(0, 10), (9, 20)], [])
        with self.assertRaisesRegex(ValueError, "no exon"):
            geometry((0, 20), [], [])

    def test_refuse_incomplete_or_mismatched_sources(self):
        template = ["1\t1\t2\t1\t2\t+\tG\tT\tcoding\t1\t2\t"]
        with self.assertRaisesRegex(ValueError, "missing transcript"):
            list(rebuild("GRCg7w", template, []))
        with self.assertRaisesRegex(ValueError, "duplicate"):
            list(rebuild("GRCg7w", template * 2, []))
        with self.assertRaisesRegex(ValueError, "strand mismatch"):
            list(rebuild("GRCg7w", template, ["1\t.\tmRNA\t2\t2\t.\t-\t.\tID=T"]))

    def test_guard_source_and_destination(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "source.gff"
            output = Path(folder) / "genes.refbed"
            source.write_bytes(b"")
            with self.assertRaisesRegex(ValueError, "unexpected GFF3"):
                convert("araTha1", source, source, output)
            with patch.dict(RELEASES, {"araTha1": (hashlib.sha256(b"").hexdigest(), 1)}):
                with self.assertRaisesRegex(ValueError, "expected 1 transcripts"):
                    convert("araTha1", source, source, output)
            self.assertFalse(output.exists())
            output.write_bytes(b"existing")
            with self.assertRaises(FileExistsError):
                convert("araTha1", source, source, output)
            self.assertEqual(output.read_bytes(), b"existing")


if __name__ == "__main__":
    unittest.main()
