"""Regression tests for validated branch selection; no network calls."""
import importlib.util
from pathlib import Path
import unittest
import tempfile
import json
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    "pages", Path(__file__).resolve().parents[1] / "scripts" / "assemble-pages.py")
pages = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pages)

A, B, C, D = (c * 40 for c in "abcd")
REPO = "HRAshton/ditoo-mic-web"
BRANCH = "feat/web-app"

def run(id, sha, branch=BRANCH, event="push"):
    return {"id":id,"head_sha":sha,"head_branch":branch,"event":event,
            "head_repository":{"full_name":REPO}}

def jobs(conclusion, browser="success"):
    return [{"jobs":[{"name":"tests","conclusion":conclusion,"steps":[
        {"name":"Compare against pinned Python SDK","conclusion":"success"},
        {"name":"Browser interaction and layout checks","conclusion":browser}]}]}]

class TestedPages(unittest.TestCase):
    def select(self, runs, replies, current_branch="main", current_sha=D):
        def api(path,*fields):
            if "/workflows/" in path:
                return [{"workflow_runs":runs}]
            return replies[int(path.split("/")[-2])]
        ancestry = {(A,A),(A,B),(A,C),(B,B),(B,C),(C,C),(D,D)}
        with patch.object(pages,"api",side_effect=api), \
             patch.object(pages,"ancestor",side_effect=lambda s,h:(s,h) in ancestry), \
             patch.object(pages,"git",side_effect=lambda *args: str({A:2,B:1,C:0}[args[-1].split("..")[0]]).encode()):
            return pages.tested_commit(BRANCH,C,REPO,current_branch,current_sha)

    def test_failed_head_keeps_last_tested_ancestor(self):
        self.assertEqual(self.select([run(3,C),run(2,B),run(1,A)],
                                     {3:jobs("failure"),2:jobs("success"),1:jobs("success")}),B)

    def test_skips_old_tests_without_browser_and_non_push(self):
        self.assertIsNone(self.select([run(3,C,event="pull_request"),run(2,B),run(1,A)],
                                      {2:jobs("success","skipped"),1:jobs("failure")}))

    def test_current_needs_success_commit_is_eligible(self):
        self.assertEqual(self.select([],{},BRANCH,B),B)

    def test_force_pushed_away_commit_is_not_eligible(self):
        self.assertIsNone(self.select([run(4,D)],{},BRANCH,D))

    def test_release_stamps_entire_module_graph_and_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "src").mkdir()
            (root / "src" / "app.mjs").write_text('import "./other.mjs";', encoding="utf-8")
            (root / "src" / "other.mjs").write_text("export {};", encoding="utf-8")
            (root / "style.css").write_text("body {}", encoding="utf-8")
            (root / "index.html").write_text(
                '<head><meta name="ditoo-build" content="development">'
                '<link href="./style.css"></head><script type="module">const entry = "./src/app.mjs";</script>',
                encoding="utf-8")
            pages.stamp_release(root, A)
            index = (root / "index.html").read_text()
            self.assertIn("./_build/" + A + "/src/app.mjs", index)
            self.assertIn("./_build/" + A + "/style.css", index)
            self.assertIn('content="' + A + '"', index)
            self.assertEqual(json.loads((root / "version.json").read_text()), {"revision": A})
            self.assertEqual((root / "_build" / A / "src" / "app.mjs").read_text(), 'import "./other.mjs";')
            self.assertTrue((root / "_build" / A / "src" / "other.mjs").exists())
            self.assertFalse((root / "src").exists())

if __name__ == "__main__":
    unittest.main()
