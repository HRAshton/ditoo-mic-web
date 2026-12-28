"""Assemble static Pages previews from current repository branches."""
import html
import io
import json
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

def main():
    root = Path("_site")
    if root.exists():
        shutil.rmtree(root)
    root.mkdir()
    refs = git("for-each-ref", "--format=%(refname:strip=3)", "refs/remotes/origin/").decode().splitlines()
    previews = {}
    reserved = {"src", "index-html", "style-css", "previews-json"}
    for name in sorted(refs):
        if name == "HEAD":
            continue
        ref = "refs/remotes/origin/" + name
        if subprocess.run(["git", "cat-file", "-e", ref + ":web/index.html"],
                          stderr=subprocess.DEVNULL).returncode:
            continue
        value = slug(name)
        if value in reserved or (value == "main" and name != "main") or value in previews:
            raise ValueError(f"preview path collision for {name!r}: {value}")
        previews[value] = name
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
    (root / ".nojekyll").touch()
    print(json.dumps(previews, indent=2))

if __name__ == "__main__":
    main()
