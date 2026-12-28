"""Assemble static Pages previews from current repository branches."""
import html
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile

def git(*args):
    return subprocess.check_output(["git", *args])

def slug(ref):
    value = re.sub(r"[^a-z0-9]+", "-", ref.lower()).strip("-")
    if not value or len(value) > 100:
        raise ValueError(f"invalid preview path: {ref}")
    return value

def stamp_release(path, revision):
    """Version the whole module graph, CSS, and per-site release manifest."""
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Invalid release revision")
    entry = path / "index.html"
    content = entry.read_text(encoding="utf-8")
    target = path / "_build" / revision
    target.mkdir(parents=True, exist_ok=False)
    for name in ("src", "style.css"):
        shutil.move(str(path / name), str(target / name))
    prefix = "./_build/" + revision + "/"
    # Also handle older, already-tested branch revisions with static script tags.
    marker = '<meta name="ditoo-build" content="development">'
    if marker in content:
        content = content.replace(marker, f'<meta name="ditoo-build" content="{revision}">')
    else:
        content = content.replace("</head>", f'<meta name="ditoo-build" content="{revision}"></head>', 1)
    for name in ("src/app.mjs", "style.css"):
        content = content.replace('"./' + name + '"', '"' + prefix + name + '"')
    entry.write_text(content, encoding="utf-8")
    (path / "version.json").write_text(json.dumps({"revision": revision}), encoding="utf-8")


def copy_site(ref, path):
    path.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(git("archive", ref, "web"))) as tar:
        for member in tar.getmembers():
            parts = Path(member.name).parts
            if not parts or parts[0] != "web" or ".." in parts or member.name.startswith("/"):
                raise ValueError("unsafe archive path")
            if member.isdir():
                continue
            if not member.isfile() or len(parts) < 2:
                raise ValueError("unsupported archive member")
            target = path.joinpath(*parts[1:])
            target.parent.mkdir(parents=True, exist_ok=True)
            with tar.extractfile(member) as source, target.open("wb") as dest:
                shutil.copyfileobj(source, dest)
    for module in path.rglob("*.mjs"):
        subprocess.run(["node", "--check", str(module)], check=True)
    if (path / "src" / "video-vendor.json").is_file():
        # Resolve from the publisher checkout, never execute a script from a selected preview.
        helper = Path(__file__).resolve().with_name("prepare-video-vendor.py")
        subprocess.run(["python3", str(helper), str(path / "src")], check=True)
    stamp_release(path, ref)

def ancestor(sha, head):
    if not re.fullmatch(r"[0-9a-f]{40}", sha or ""):
        return False
    return subprocess.run(["git", "merge-base", "--is-ancestor", sha, head],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0

def api(path, *fields):
    command = ["gh", "api", "--method", "GET", "--paginate", "--slurp", path]
    for key, value in fields:
        command.extend(["-f", f"{key}={value}"])
    return json.loads(subprocess.check_output(command))

def tested_commit(branch, head, repository, current_branch, current_sha):
    """Select only a tested ancestor, never an arbitrary current branch tip.

    Test-job success is independent of deployment approval/failure. A later
    run can include a branch whose tests passed while its deploy was queued.
    """
    candidates = set()
    if branch == current_branch and ancestor(current_sha, head):
        candidates.add(current_sha)
    runs = api(f"repos/{repository}/actions/workflows/test.yml/runs",
               ("branch", branch), ("per_page", "100"))
    for page in runs:
        for run in page["workflow_runs"]:
            sha = run.get("head_sha")
            if (run.get("event") not in ("push", "workflow_dispatch")
                    or run.get("head_branch") != branch
                    or (run.get("head_repository") or {}).get("full_name") != repository
                    or not ancestor(sha, head) or sha in candidates):
                continue
            # Skip ancestors of an already validated candidate: they cannot be newer.
            if any(ancestor(sha, c) for c in candidates):
                continue
            jobs = api(f"repos/{repository}/actions/runs/{run['id']}/jobs",
                       ("per_page", "100"))
            for job_page in jobs:
                for job in job_page["jobs"]:
                    if job.get("name") != "tests" or job.get("conclusion") != "success":
                        continue
                    passed = {s["name"] for s in job.get("steps", [])
                              if s.get("conclusion") == "success"}
                    if {"Compare against pinned Python SDK",
                        "Browser interaction and layout checks"}.issubset(passed):
                        candidates.add(sha)
    if not candidates:
        return None
    # Prefer the closest validated commit in the branch's current history.
    return min(candidates, key=lambda sha: (
        int(git("rev-list", "--count", sha + ".." + head)), sha))

def main():
    root = Path("_site")
    if root.exists():
        shutil.rmtree(root)
    root.mkdir()
    refs = git("for-each-ref", "--format=%(refname:strip=3)", "refs/remotes/origin/").decode().splitlines()
    previews = {}
    revisions = {}
    repository = os.environ["GITHUB_REPOSITORY"]
    current_branch = os.environ["TESTED_BRANCH"]
    current_sha = os.environ["TESTED_SHA"]
    if not re.fullmatch(r"[0-9a-f]{40}", current_sha):
        raise ValueError("Missing validated commit")
    reserved = {"src", "index-html", "style-css", "previews-json", "revisions-json", "version-json", "build"}
    for name in sorted(refs):
        if name == "HEAD":
            continue
        head = git("rev-parse", "refs/remotes/origin/" + name).decode().strip()
        ref = tested_commit(name, head, repository, current_branch, current_sha)
        if ref is None:
            print(f"Skipping {name}: no successful browser-tested commit")
            continue
        if subprocess.run(["git", "cat-file", "-e", ref + ":web/index.html"],
                          stderr=subprocess.DEVNULL).returncode:
            continue
        value = slug(name)
        if value in reserved or (value == "main" and name != "main") or value in previews:
            raise ValueError(f"preview path collision for {name!r}: {value}")
        previews[value] = name
        revisions[value] = ref
        copy_site(ref, root / value)
    if "main" in previews:
        for item in (root / "main").iterdir():
            dest = root / item.name
            if dest.exists():
                raise ValueError(f"production path collides with preview: {dest}")
            if item.is_dir():
                shutil.copytree(item, dest)
            else:
                shutil.copy2(item, dest)
    else:
        links = "".join(f'<li><a href="./{html.escape(path)}/">{html.escape(name)}</a></li>'
                        for path, name in previews.items())
        (root / "index.html").write_text('<!doctype html><meta charset="utf-8">'
            '<title>Ditoo Studio previews</title><h1>Ditoo Studio</h1>'
            '<p>Production is not published yet. Available previews:</p><ul>'
            + links + '</ul>', encoding="utf-8")
    (root / "previews.json").write_text(json.dumps(previews, indent=2), encoding="utf-8")
    (root / "revisions.json").write_text(json.dumps(revisions, indent=2), encoding="utf-8")
    (root / ".nojekyll").touch()
    print(json.dumps(previews, indent=2))

if __name__ == "__main__":
    main()
