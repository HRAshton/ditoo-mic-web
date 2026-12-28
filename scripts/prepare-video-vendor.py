"""Prepare a pinned same-origin worker distribution, without npm lifecycle scripts."""
import json
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import sys

PACKAGE = "@project516/yt-dlp-wasm@0.9.5"

def prepare(src):
    manifest = src / "video-vendor.json"
    if not manifest.is_file():
        return
    if json.loads(manifest.read_text()) != {"package":"@project516/yt-dlp-wasm","version":"0.9.5"}:
        raise ValueError("Unexpected experimental video dependency")
    dest = src / "vendor" / "yt-dlp-wasm"
    if dest.exists():
        shutil.rmtree(dest)
    with tempfile.TemporaryDirectory() as tmp:
        result = json.loads(subprocess.check_output(
            ["npm", "pack", "--ignore-scripts", "--json", PACKAGE], cwd=tmp))
        archive = Path(tmp) / result[0]["filename"]
        with tarfile.open(archive) as tf:
            for member in tf.getmembers():
                parts = Path(member.name).parts
                if not parts or parts[0] != "package" or ".." in parts or member.name.startswith("/"):
                    raise ValueError("Unsafe package archive")
                if member.isdir():
                    continue
                if not member.isfile() or len(parts)<2:
                    raise ValueError("Unsupported package entry")
                if parts[1] not in ("src","dist","package.json") and not parts[1].startswith("LICENSE"):
                    continue
                target = dest.joinpath(*parts[1:])
                target.parent.mkdir(parents=True,exist_ok=True)
                with tf.extractfile(member) as source, target.open("wb") as output:
                    shutil.copyfileobj(source,output)
    for required in ("src/browser.mjs","src/worker.mjs","package.json"):
        if not (dest / required).is_file():
            raise ValueError("Incomplete video engine: "+required)
    # The release can initialize from a snapshot or the package wheel.
    if (dest / "dist/snapshot.bin").is_file():
        runtime = {"snapshotURL":"./dist/snapshot.bin"}
    else:
        manifest = dest / "dist/wheel.json"
        if not manifest.is_file():
            raise ValueError("Video engine distribution lacks snapshot and wheel manifest")
        wheel = json.loads(manifest.read_text())["wheel"]
        if Path(wheel).name != wheel or not wheel.endswith(".whl") or not (dest / "dist" / wheel).is_file():
            raise ValueError("Incomplete video engine wheel")
        runtime = {"wheelURL":"./dist/"+wheel}
    (dest / "runtime.json").write_text(json.dumps(runtime))
    # Keep the original package notices and a release-specific source pointer
    # beside the distributed worker and runtime.
    (dest / "THIRD-PARTY.txt").write_text(
        "yt-dlp-wasm: " + PACKAGE + "\n"
        "Upstream declared license: AGPL-3.0-or-later AND Unlicense\n"
        "Source: https://github.com/Project516/yt-dlp-wasm/tree/js-v0.9.5\n"
        "Release: https://github.com/Project516/yt-dlp-wasm/releases/tag/js-v0.9.5\n"
        "Original package notices are retained without modification.\n",
        encoding="utf-8")
    print("Prepared", PACKAGE, runtime)

if __name__ == "__main__":
    prepare(Path(sys.argv[1] if len(sys.argv)>1 else "web/src"))
