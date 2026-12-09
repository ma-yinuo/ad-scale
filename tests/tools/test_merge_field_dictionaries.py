"""Regression tests for the T-011 merge command."""

import csv
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("merge_field_dictionaries.py").resolve()
FIELDS = (
    "所属模块", "字段ID", "显示名称", "规则版本", "允许缺失状态",
    "允许录入角色", "确认状态", "疑点ID", "PDF物理页", "原题号",
)


class MergeFieldDictionariesTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.out = self.directory / "field-dictionary.csv"
        self.preview = self.directory / "field-dictionary-preview.csv"
        self.args = [sys.executable, "-X", "utf8", str(SCRIPT)]

    def prepare_shards(self, *, t007=152, t008=190, missing_version=False):
        for shard, module, prefix, count in (
            ("t007", "HAMD", "hamd", t007),
            ("t008", "MEDICAL-HISTORY", "history", t008),
            ("t009", "SCD-Q9", "scdq9", 84),
            ("cdr-adas", "ADAS-Cog", "adas", 48),
        ):
            path = self.directory / f"{shard}.csv"
            with path.open("w", encoding="utf-8", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(FIELDS)
                for index in range(count):
                    version = "" if missing_version and shard == "t007" and index == 0 else "test-v1"
                    writer.writerow((
                        module, f"{prefix}.item_{index:03}", "测试项", version, "未填",
                        "医务人员", "原文已核对", "", 1, index,
                    ))
            self.args.extend((f"--{shard}", str(path)))

    def run_merge(self, *args):
        return subprocess.run(
            [*self.args, *args], cwd=self.directory, capture_output=True, encoding="utf-8",
        )

    def row_count(self, path):
        with path.open(encoding="utf-8-sig", newline="") as stream:
            return sum(1 for _ in csv.DictReader(stream))

    def test_formal_merge_rejects_missing_row_without_replacing_output(self):
        self.prepare_shards(t007=151)
        result = self.run_merge("--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(self.out.exists())
        self.out.write_bytes(b"previous output")
        result = self.run_merge("--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.out.read_bytes(), b"previous output")

    def test_formal_merge_rejects_offsetting_row_count_errors(self):
        self.prepare_shards(t007=151, t008=191)
        result = self.run_merge("--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(self.out.exists())

    def test_explicit_preview_can_write_incomplete_shards(self):
        self.prepare_shards(t007=151)
        result = self.run_merge("--preview", "--out", str(self.preview))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.row_count(self.preview), 473)

    def test_preview_cannot_overwrite_formal_output(self):
        self.prepare_shards(t007=151)
        self.out.write_bytes(b"previous output")
        result = self.run_merge("--preview", "--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.out.read_bytes(), b"previous output")

    def test_preview_still_rejects_missing_version(self):
        self.prepare_shards(t007=151, missing_version=True)
        result = self.run_merge("--preview", "--out", str(self.preview))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("hamd.item_000", result.stdout)
        self.assertFalse(self.preview.exists())

    def test_formal_merge_emits_all_expected_rows(self):
        self.prepare_shards()
        result = self.run_merge("--out", str(self.out))
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertEqual(self.row_count(self.out), 474)


if __name__ == "__main__":
    unittest.main()
