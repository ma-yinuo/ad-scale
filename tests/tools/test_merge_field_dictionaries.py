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

    def prepare_shards(self, *, t007=152, t008=191, missing_version=False,
                       diagnosis_issue="", include_t010=False):
        shards = [
            ("t007", "HAMD", "hamd", t007),
            ("t008", "MEDICAL-HISTORY", "history", t008),
            ("t009", "SCD-Q9", "scdq9", 91 if include_t010 else 84),
            ("cdr-adas", "ADAS-Cog", "adas", 48),
        ]
        if include_t010:
            shards.append(("t010", "MMSE", "mmse", 629))
        ledger = self.directory / "docs" / "week1" / "material-issues.md"
        ledger.parent.mkdir(parents=True)
        ledger.write_text(
            "# 疑点台账\n\n| 疑点 ID | 观察 |\n|---|---|\n| MAT-TEST-01 | 测试疑点 |\n",
            encoding="utf-8",
        )
        for shard, module, prefix, count in shards:
            path = self.directory / f"{shard}.csv"
            with path.open("w", encoding="utf-8", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(FIELDS)
                for index in range(count):
                    version = "" if missing_version and shard == "t007" and index == 0 else "test-v1"
                    if shard == "t008" and index == 0:
                        writer.writerow((
                            "DIAGNOSIS", "diagnosis.j", "诊断", version, "未填",
                            "医生", "原文已核对", diagnosis_issue, 1, "J",
                        ))
                    elif shard == "t010":
                        writer.writerow((
                            module, f"{prefix}.item_{index:03}", "测试项", version, "未填；无法完成",
                            "医务评定人员", "原文已核对；待QA复核", "", 1, index,
                        ))
                    else:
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
        self.prepare_shards(t008=190, include_t010=True)
        result = self.run_merge("--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("t008 行数 190，预期 191", result.stdout)
        self.assertFalse(self.out.exists())
        self.out.write_bytes(b"previous output")
        result = self.run_merge("--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.out.read_bytes(), b"previous output")

    def test_formal_merge_rejects_offsetting_row_count_errors(self):
        self.prepare_shards(t007=151, t008=192, include_t010=True)
        result = self.run_merge("--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(self.out.exists())

    def test_explicit_preview_can_write_incomplete_shards(self):
        self.prepare_shards(t007=151, t008=190)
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

    def test_formal_merge_requires_t010(self):
        self.prepare_shards()
        result = self.run_merge("--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("--t010", result.stderr)
        self.assertFalse(self.out.exists())

    def test_merge_retains_doctor_only_role(self):
        self.prepare_shards(diagnosis_issue="MAT-TEST-01")
        result = self.run_merge("--preview", "--out", str(self.preview))
        self.assertEqual(result.returncode, 0, result.stdout)
        with self.preview.open(encoding="utf-8-sig", newline="") as stream:
            rows = {r["字段ID"]: r for r in csv.DictReader(stream)}
        self.assertEqual(rows["diagnosis.j"]["允许录入角色"], "医生")
        self.assertEqual(rows["history.item_001"]["允许录入角色"], "医务人员")

    def test_formal_merge_rejects_unregistered_issue(self):
        self.prepare_shards(diagnosis_issue="MAT-TEST-01；MAT-TEST-99", include_t010=True)
        result = self.run_merge("--out", str(self.out))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("diagnosis.j", result.stdout)
        self.assertIn("MAT-TEST-99", result.stdout)
        self.assertFalse(self.out.exists())

    def test_formal_merge_includes_new_questionnaire_and_specialized_shards(self):
        self.prepare_shards(include_t010=True)
        result = self.run_merge("--out", str(self.out))
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        with self.out.open(encoding="utf-8-sig", newline="") as stream:
            rows = {r["字段ID"]: r for r in csv.DictReader(stream)}
        self.assertEqual(len(rows), 1111)
        self.assertEqual(rows["mmse.item_628"]["允许录入角色"], "医务评定人员")
        self.assertEqual(rows["mmse.item_628"]["复核岗位"], "QA")
        self.assertEqual(rows["mmse.item_628"]["允许缺失状态"], "未填、无法完成")


if __name__ == "__main__":
    unittest.main()
