#!/usr/bin/env python3
"""Index repository and template trees and prepare scan-compatible CI logs."""

import argparse
import csv
import gzip
import hashlib
import re
import subprocess
import tarfile
import zipfile
from pathlib import Path

AUTOMATION_ROOTS = (
    ".github/",
    "scripts/",
    "js/scripts/",
    "python/scripts/",
    ".husky/",
    ".changeset/",
    "changelog.d/",
    "eslint-rules/",
)
AUTOMATION_CONFIGS = {
    ".gitattributes",
    ".gitignore",
    ".jscpd.json",
    ".lycheeignore",
    ".npmrc",
    ".nvmrc",
    ".pre-commit-config.yaml",
    ".pre-commit-hooks.yaml",
    ".prettierignore",
    ".prettierrc",
    ".python-version",
    ".ruff.toml",
    ".secretlintignore",
    ".secretlintrc.json",
    "bunfig.toml",
    "deno.json",
    "deno.lock",
    "eslint.config.js",
    "lychee.toml",
    "package.json",
    "package-lock.json",
    "pyproject.toml",
    "ruff.toml",
    "uv.lock",
}
SIGNAL = re.compile(
    r"##\[(?:warning|error)\]|\b(?:npm (?:error|ERR!) code EBADENGINE|"
    r"The lockfile is out of date|not ok \d+|Not rerunning .*supersedes it|"
    r"Failed to find dynload path|python2: not found)\b",
    re.IGNORECASE,
)
ANSI = re.compile(r"\x1b\[[0-9;]*m")


def git_tree(ref):
    raw = subprocess.check_output(["git", "ls-tree", "-rz", ref])
    return {
        name.decode(): meta.decode().split()[2]
        for entry in raw.split(b"\0")
        if entry
        for meta, name in [entry.split(b"\t", 1)]
    }


def blob_sha(path):
    if path.is_symlink():
        data = str(path.readlink()).encode()
        return hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
    digest = hashlib.sha1(f"blob {path.stat().st_size}\0".encode())
    with path.open("rb") as stream:
        for data in iter(lambda: stream.read(65536), b""):
            digest.update(data)
    return digest.hexdigest()


def template_tree(root):
    return {
        path.relative_to(root).as_posix(): blob_sha(path)
        for path in root.rglob("*")
        if path.is_file() or path.is_symlink()
    }


def inventory(output, ref, roots):
    trees = [git_tree(ref), *(template_tree(root) for root in roots)]
    all_paths = set().union(*trees)
    with output.open("w", newline="") as stream:
        writer = csv.writer(stream, delimiter="\t", lineterminator="\n")
        writer.writerow(["scope", "path", "sanitizer", "javascript", "python"])
        for path in sorted(all_paths):
            scope = (
                "CI"
                if path.startswith(AUTOMATION_ROOTS) or path in AUTOMATION_CONFIGS
                else "other"
            )
            writer.writerow([scope, path, *(tree.get(path, "-") for tree in trees)])


def gzip_archives(directory):
    for source in sorted(directory.glob("*-attempt-*.zip")):
        target = source.with_suffix(".tar.gz")
        with (
            zipfile.ZipFile(source) as original,
            target.open("wb") as outfile,
            gzip.GzipFile(
                filename="", mode="wb", fileobj=outfile, mtime=0
            ) as compressed,
            tarfile.open(
                fileobj=compressed, mode="w|", format=tarfile.PAX_FORMAT
            ) as archive,
        ):
            for member in original.infolist():
                if member.is_dir():
                    continue
                entry = tarfile.TarInfo(member.filename)
                entry.size = member.file_size
                with original.open(member) as content:
                    archive.addfile(entry, content)


def scan(stream, writer, file, member=""):
    for number, raw in enumerate(stream, start=1):
        line = ANSI.sub("", raw.decode("utf-8-sig", errors="replace")).strip()
        if SIGNAL.search(line) and 'echo "::' not in line:
            writer.writerow([file.name, member, number, line])


def index_logs(directory):
    with (directory / "signals.tsv").open("w", newline="") as output:
        writer = csv.writer(output, delimiter="\t", lineterminator="\n")
        writer.writerow(["archive", "member", "line", "message"])
        for path in sorted(directory.glob("*-attempt-*")):
            if path.suffix == ".log":
                with path.open("rb") as stream:
                    scan(stream, writer, path)
            elif path.name.endswith(".tar.gz"):
                with tarfile.open(path, "r|gz") as archive:
                    for member in archive:
                        if member.isfile() and "/" in member.name:
                            with archive.extractfile(member) as stream:
                                scan(stream, writer, path, member.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("baseline")
    parser.add_argument("javascript", type=Path)
    parser.add_argument("python", type=Path)
    args = parser.parse_args()
    inventory(
        args.evidence / "research" / "tree-comparison.tsv",
        args.baseline,
        [args.javascript, args.python],
    )
    directory = args.evidence / "ci-logs"
    gzip_archives(directory)
    index_logs(directory)


if __name__ == "__main__":
    main()
