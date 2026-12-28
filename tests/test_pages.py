"""Regression tests for validated branch selection; no network calls."""
import importlib.util
from pathlib import Path
import unittest
import tempfile
import json
import io
import tarfile
import subprocess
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


    def test_cross_branch_publication_includes_vendor_from_selected_revision(self):
        # Real archive extraction, vendor preparation, and release stamping.
        # The publishing checkout (main) has no video manifest of its own.
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            src = root / "site"
            archive = io.BytesIO()
            files = {
                "web/index.html": '<head><meta name="ditoo-build" content="development"><link href="./style.css"></head><script type="module">const entry = "./src/app.mjs";</script>',
                "web/style.css": "body {}",
                "web/src/app.mjs": "export {};",
                "web/src/video-vendor.json": '{"package":"@project516/yt-dlp-wasm","version":"0.9.5"}',
            }
            with tarfile.open(fileobj=archive, mode="w") as tf:
                for name, content in files.items():
                    data = content.encode()
                    info = tarfile.TarInfo(name)
                    info.size = len(data)
                    tf.addfile(info, io.BytesIO(data))
            package = root / "fixture.tgz"
            with tarfile.open(package, "w:gz") as tf:
                for name, content in {
                    "package/src/browser.mjs": "export {};",
                    "package/src/worker.mjs": "export {};",
                    "package/dist/snapshot.bin": "fixture runtime",
                    "package/package.json": "{}",
                    "package/LICENSE.upstream": "fixture license",
                }.items():
                    data = content.encode()
                    info = tarfile.TarInfo(name)
                    info.size = len(data)
                    tf.addfile(info, io.BytesIO(data))
            spec = importlib.util.spec_from_file_location(
                "vendor", Path(pages.__file__).with_name("prepare-video-vendor.py"))
            vendor = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(vendor)
            actual_run = subprocess.run
            def build(command, **kwargs):
                if command[0] == "python3":
                    self.assertEqual(Path(command[1]), Path(vendor.__file__))
                    def pack(args, cwd):
                        self.assertEqual(args, ["npm", "pack", "--ignore-scripts", "--json",
                                                "@project516/yt-dlp-wasm@0.9.5"])
                        target = Path(cwd) / "fixture.tgz"
                        target.write_bytes(package.read_bytes())
                        return b'[{"filename":"fixture.tgz"}]'
                    with patch.object(vendor.subprocess, "check_output", side_effect=pack):
                        vendor.prepare(Path(command[2]))
                    return subprocess.CompletedProcess(command, 0)
                return actual_run(command, **kwargs)
            with patch.object(pages, "git", return_value=archive.getvalue()) as git, \
                 patch.object(pages.subprocess, "run", side_effect=build):
                pages.copy_site(B, src)
            git.assert_called_once_with("archive", B, "web")
            dest = src / "_build" / B / "src" / "vendor" / "yt-dlp-wasm"
            self.assertTrue((dest / "src/worker.mjs").is_file())
            self.assertEqual((dest / "dist/snapshot.bin").read_text(), "fixture runtime")
            self.assertEqual(json.loads((dest / "runtime.json").read_text()), {"snapshotURL":"./dist/snapshot.bin"})
            self.assertEqual((dest / "LICENSE.upstream").read_text(), "fixture license")
            self.assertIn("js-v0.9.5", (dest / "THIRD-PARTY.txt").read_text())

    def test_vendor_manifest_rejects_unapproved_package_without_network(self):
        spec = importlib.util.spec_from_file_location(
            "vendor", Path(pages.__file__).with_name("prepare-video-vendor.py"))
        vendor = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(vendor)
        with tempfile.TemporaryDirectory() as directory:
            src = Path(directory)
            (src / "video-vendor.json").write_text('{"package":"other","version":"0.9.5"}')
            with patch.object(vendor.subprocess, "check_output") as pack:
                with self.assertRaisesRegex(ValueError, "Unexpected experimental video dependency"):
                    vendor.prepare(src)
                pack.assert_not_called()

if __name__ == "__main__":
    unittest.main()
