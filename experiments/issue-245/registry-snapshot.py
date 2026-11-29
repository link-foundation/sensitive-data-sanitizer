"""Collect registry releases for the current and comparison dependency graphs."""

import concurrent.futures
import json
import re
import runpy
import subprocess
import sys
from pathlib import Path

inventory = runpy.run_path("experiments/issue-102/dependency-inventory.py")
action_inventory = runpy.run_path("experiments/issue-102/action-inventory.py")
npm_metadata = inventory["npm_metadata"]
get_json = inventory["get_json"]
latest_action = action_inventory["latest"]
base, destination = sys.argv[1:]


def versions_of(path):
    old = subprocess.run(
        ["git", "show", f"{base}:{path}"], capture_output=True, text=True
    )
    return [old.stdout, Path(path).read_text()]


npm_names = {"npm", "npm-check-updates"}
for lock in [
    "package-lock.json",
    ".github/actions/artifact-transport/package-lock.json",
    "examples/universal-app/package-lock.json",
]:
    for content in versions_of(lock):
        for location, package in json.loads(content)["packages"].items():
            if (
                "node_modules/" in location
                and not package.get("link")
                and not package.get("resolved", "").startswith("file:")
            ):
                npm_names.add(
                    package.get("name") or location.rsplit("node_modules/", 1)[1]
                )
for content in versions_of("deno.lock"):
    npm_names.update(
        re.match(r"^(@[^/]+/[^@]+|[^@]+)@", key)[1]
        for key in json.loads(content)["npm"]
    )

python_names = {
    "git-filter-repo",
    "pip",
    "pip-audit",
    "pipx",
    "ruff",
    "shellcheck-py",
    "uv",
    "zizmor",
}
for manifest in [
    "experiments/benchmark/requirements-build.txt",
    "experiments/benchmark/requirements.txt",
    "experiments/benchmark/requirements.lock",
    "dev/log/issues/102/pulls/103/research/requirements-python314.txt",
]:
    for content in versions_of(manifest):
        python_names.update(re.findall(r"^([\w.-]+)(?:==| @ )", content, re.M))


def pypi_metadata(name):
    source = f"https://pypi.org/pypi/{name}/json"
    info = get_json(source)["info"]
    return name, {
        key: info[key]
        for key in ("version", "requires_python", "requires_dist", "project_urls")
    } | {"source": source}


actions = set()
for file in Path(".github").rglob("*.yml"):
    if "node_modules" not in file.parts:
        actions.update(
            re.findall(
                r"^\s*(?:-\s+)?uses:\s+([\w.-]+/[\w.-]+)(?:/[^\s@]+)?@",
                file.read_text(),
                re.M,
            )
        )

tool_repos = {
    "adoptium/temurin21-binaries",
    "adoptium/temurin27-binaries",
    "betterleaks/betterleaks",
    "cli/cli",
    "denoland/deno",
    "docker/buildx",
    "gitleaks/gitleaks",
    "jqlang/jq",
    "koalaman/shellcheck",
    "lycheeverse/lychee",
    "moby/buildkit",
    "oven-sh/bun",
    "rhysd/actionlint",
    "trufflesecurity/trufflehog",
    "zizmorcore/zizmor",
}

with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
    results = {
        "npm": dict(executor.map(npm_metadata, sorted(npm_names))),
        "python": dict(executor.map(pypi_metadata, sorted(python_names))),
        "github": dict(executor.map(latest_action, sorted(actions | tool_repos))),
    }
Path(destination).write_text(json.dumps(results, indent=2) + "\n")
for ecosystem, data in results.items():
    print(f"{ecosystem}: {len(data)} published versions")
