#!/usr/bin/env python3
"""Audit every tracked Python requirements file.

Committed locks are audited directly. For unlocked manifests uv resolves wheel
metadata without running build hooks. For the benchmark, pip-audit reads the
hash-locked install so the reviewed Presidio source is included in the audit.
Set CI_SCRIPTS_DEBUG=1 to print the commands and discovered dependency surfaces.
"""

import json
import os
import re
import subprocess
import sysconfig
import tempfile
from importlib.metadata import distributions
from pathlib import Path

BENCHMARK_INPUT = Path("experiments/benchmark/requirements.txt")
BENCHMARK_RESOLUTION = (
    "dev/log/issues/102/pulls/103/research/requirements-python314.txt"
)


def discover():
    paths = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")
    manifests = []
    for path in filter(None, paths):
        if path != BENCHMARK_RESOLUTION and path.startswith(
            ("dev/log/", "docs/case-studies/")
        ):
            continue
        name = Path(path).name
        if name.startswith("requirements") and name.endswith(".txt"):
            manifests.append(path)
        elif name in {
            "pyproject.toml",
            "Pipfile",
            "Pipfile.lock",
            "setup.py",
            "setup.cfg",
        }:
            raise ValueError(f"Unmapped Python dependency manifest: {path}")
    return sorted(manifests)


def benchmark_audit_command():
    # pip-audit skips direct URLs in --requirement mode. Read installed
    # distribution metadata from the dedicated benchmark environment instead.
    site_packages = sysconfig.get_path("purelib")
    lock = BENCHMARK_INPUT.with_suffix(".lock").read_text().splitlines()[2:]
    archive = Path(BENCHMARK_RESOLUTION).read_text().splitlines()[2:]
    if lock != archive:
        raise ValueError("Regenerate both benchmark locks from requirements.txt")
    direct_requirements = {
        line
        for line in BENCHMARK_INPUT.read_text().splitlines()
        if line and not line.startswith("#")
    }
    locked_requirements = {line.removesuffix(" \\") for line in lock}
    if missing := direct_requirements - locked_requirements:
        raise ValueError(
            f"Missing benchmark lock entries: {', '.join(sorted(missing))}"
        )
    installed = {
        re.sub(r"[-_.]+", "-", dist.metadata["Name"].lower()): dist
        for dist in distributions(path=[site_packages])
    }
    for line in lock:
        match = re.match(r"^([\w.-]+)(?:==(\S+)| @ (\S+))", line)
        if not match:
            continue
        name, version, source = match.groups()
        dist = installed.get(name)
        if dist is None or (version and dist.version != version):
            raise ValueError(f"Install the locked benchmark package {name} first")
        if source:
            url, _, subdirectory = source.partition("#subdirectory=")
            direct = json.loads(dist.read_text("direct_url.json") or "{}")
            if (
                direct.get("url") != url
                or direct.get("subdirectory", "") != subdirectory
            ):
                raise ValueError(f"Install {name} from the locked source first")
    return [
        "pip-audit",
        "--strict",
        "--progress-spinner",
        "off",
        "--path",
        site_packages,
    ]


def audit(manifests):
    status = 0
    python_version = (
        (Path(__file__).resolve().parents[1] / ".python-version").read_text().strip()
    )
    benchmark_checked = False
    with tempfile.TemporaryDirectory(prefix="python-audit-") as directory:
        for index, manifest in enumerate(manifests):
            if manifest in {str(BENCHMARK_INPUT), BENCHMARK_RESOLUTION}:
                if not benchmark_checked:
                    print("Auditing the hash-locked benchmark install", flush=True)
                    try:
                        result = subprocess.run(benchmark_audit_command(), check=False)
                        status |= int(result.returncode != 0)
                    except (OSError, ValueError) as error:
                        print(f"::error::{error}", flush=True)
                        status = 1
                    benchmark_checked = True
                continue
            print(f"Auditing resolved Python dependencies: {manifest}", flush=True)
            resolved = str(Path(directory) / f"resolved-{index}.txt")
            lock = Path(manifest).with_suffix(".lock")
            locked = lock.is_file()
            commands = (
                []
                if locked
                else [
                    [
                        "uv",
                        "pip",
                        "compile",
                        "--no-build",
                        "--python-version",
                        python_version,
                        "--generate-hashes",
                        "--no-annotate",
                        "--quiet",
                        manifest,
                        "--output-file",
                        resolved,
                    ],
                ]
            )
            commands.append(
                [
                    "pip-audit",
                    "--disable-pip",
                    "--require-hashes",
                    "--progress-spinner",
                    "off",
                    "--requirement",
                    str(lock) if locked else resolved,
                ]
            )
            for command in commands:
                if os.environ.get("CI_SCRIPTS_DEBUG") == "1":
                    print(f"[python-audit] {command!r}", flush=True)
                result = subprocess.run(command, check=False)
                if result.returncode:
                    print(
                        f"::error file={manifest}::Python dependency resolution or audit failed.",
                        flush=True,
                    )
                    status = 1
                    break
    return status


def main():
    manifests = discover()
    if not manifests:
        print("No tracked Python requirements files; no Python dependencies to audit.")
    return audit(manifests)


if __name__ == "__main__":
    raise SystemExit(main())
