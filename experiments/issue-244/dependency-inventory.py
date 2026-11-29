"""Compare the active lockfiles with the issue baseline and registry metadata."""

import argparse
import csv
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

NPM_PROJECTS = {
    "npm-root": "package-lock.json",
    "npm-app": "examples/universal-app/package-lock.json",
    "npm-artifact": ".github/actions/artifact-transport/package-lock.json",
}
PYTHON_INPUTS = {
    "python-direct": "experiments/benchmark/requirements.txt",
    "python-benchmark": "experiments/benchmark/requirements.lock",
    "python-build": "experiments/benchmark/requirements-build.txt",
    "python-research": "dev/log/issues/102/pulls/103/research/requirements-python314.txt",
}
NPM_KEY = re.compile(r"^(@[^/]+/[^@]+|[^@]+)@([^_]+)")
PYTHON_PIN = re.compile(r"^([\w.-]+)(?:==| @ )([^\s]+)", re.MULTILINE)
PYTHON_NAME = re.compile(r"^[\w.-]+")
FIELDS = (
    "dependency",
    "location",
    "baseline",
    "latest",
    "selected",
    "reason",
    "registry",
)


def read(path, revision=None):
    if revision:
        return subprocess.check_output(["git", "show", f"{revision}:{path}"], text=True)
    return Path(path).read_text()


def read_python_pins(path, label, revision):
    if label == "python-build" and revision:
        result = subprocess.run(
            ["git", "cat-file", "-e", f"{revision}:{path}"], capture_output=True
        )
        if result.returncode:
            return {}
    return dict(PYTHON_PIN.findall(read(path, revision)))


def load_graphs(baseline):
    inputs = NPM_PROJECTS | {"deno": "deno.lock"} | PYTHON_INPUTS
    return {
        label: tuple(
            read_python_pins(path, label, revision)
            if label.startswith("python")
            else json.loads(read(path, revision))[
                "npm" if label == "deno" else "packages"
            ]
            for revision in (baseline, None)
        )
        for label, path in inputs.items()
    }


def npm_name(location, package):
    return package.get("name") or location.split("node_modules/")[-1]


def is_external_npm(location, package):
    return "node_modules/" in location and not (
        package.get("link") or package.get("resolved", "").startswith("file:")
    )


def graph_packages(label, graph):
    if label == "deno":
        return {NPM_KEY.match(location)[1] for location in graph}
    if label.startswith("python"):
        return set(graph)
    return {
        npm_name(location, package)
        for location, package in graph.items()
        if is_external_npm(location, package)
    }


def collect_metadata(graphs, cache):
    records = (
        json.loads(cache.read_text()) if cache.exists() else {"npm": {}, "pypi": {}}
    )
    required = {"npm": set(), "pypi": set()}
    for label, pair in graphs.items():
        for graph in pair:
            required["pypi" if label.startswith("python") else "npm"].update(
                graph_packages(label, graph)
            )
    pending = [
        (kind, name)
        for kind, names in required.items()
        for name in sorted(names - records[kind].keys())
    ]
    with ThreadPoolExecutor(max_workers=6) as executor:
        for (kind, name), info in zip(
            pending, executor.map(fetch, pending), strict=True
        ):
            records[kind][name] = info
    cache.write_text(json.dumps(records, indent=2, sort_keys=True) + "\n")
    return records


def fetch(task):
    kind, name = task
    name = quote(name, safe="")
    url = (
        f"https://pypi.org/pypi/{name}/json"
        if kind == "pypi"
        else f"https://registry.npmjs.org/{name}/latest"
    )
    with urlopen(url, timeout=30) as response:
        parsed = json.load(response)
    info = parsed["info"] if kind == "pypi" else parsed
    return {"url": url} | {
        field: info[field]
        for field in ("version", "requires_dist", "engines", "deprecated")
        if field in info
    }


def npm_consumers(graph):
    consumers = {}
    for location, parent in graph.items():
        for field in (
            "dependencies",
            "devDependencies",
            "optionalDependencies",
            "peerDependencies",
        ):
            for name, constraint in parent.get(field, {}).items():
                for directory in (Path(location), *Path(location).parents):
                    target = (directory / "node_modules" / name).as_posix()
                    if target in graph:
                        consumer = npm_name(location, parent) or "(root)"
                        consumers.setdefault(target, set()).add(
                            f"{consumer} {constraint}"
                        )
                        break
    return {target: ", ".join(sorted(ranges)) for target, ranges in consumers.items()}


def npm_rows(old, new, metadata):
    consumers = npm_consumers(new)
    for location in sorted(old.keys() | new.keys()):
        if "node_modules/" not in location:
            continue
        before, current = old.get(location, {}), new.get(location, {})
        package = current or before
        name = npm_name(location, package)
        pinned, selected = before.get("version", ""), current.get("version", "")
        if not is_external_npm(location, package):
            yield (
                name,
                location,
                pinned,
                "local",
                selected,
                "In-repository adapter",
                "",
            )
            continue
        info = metadata[name]
        reason = "Current npm dist-tag"
        if not selected:
            reason = "Removed or hoisted by fresh resolution"
        elif selected != info["version"]:
            reason = f"Published consumer ranges: {consumers.get(location, 'optional platform subtree')}"
        yield (name, location, pinned, info["version"], selected, reason, info["url"])


def deno_rows(old, new, metadata):
    old_by_name = {}
    for location in old:
        name, version = NPM_KEY.match(location).groups()
        old_by_name.setdefault(name, set()).add(version)
    for location in sorted(old.keys() | new.keys()):
        name, version = NPM_KEY.match(location).groups()
        info = metadata[name]
        pinned = (
            version if location in old else ", ".join(sorted(old_by_name.get(name, ())))
        )
        selected = version if location in new else ""
        reason = "Current npm dist-tag"
        if not selected:
            reason = "Exact Deno lock key removed or peer binding changed"
        elif selected != info["version"]:
            keys = (location, f"{name}@{version}", name)
            parents = [
                parent
                for parent, value in new.items()
                if any(key in value.get("dependencies", ()) for key in keys)
            ]
            reason = (
                f"Deno consumer graph: {', '.join(parents) or 'optional/peer binding'}"
            )
        yield (name, location, pinned, info["version"], selected, reason, info["url"])


def python_rows(label, old, new, metadata):
    for name in sorted(old.keys() | new.keys()):
        info = metadata[name]
        selected = new.get(name, "")
        reason = "Current PyPI release"
        if not selected:
            reason = "Removed by fresh resolution"
        elif selected.startswith("https://"):
            reason = "Hash-locked upstream source with NumPy, preshed and logging privacy fixes missing from PyPI"
        elif selected != info["version"]:
            consumers = [
                f"{parent}: {requirement}"
                for parent in new
                for requirement in metadata[parent].get("requires_dist") or ()
                if PYTHON_NAME.match(requirement)[0].lower().replace("_", "-") == name
            ]
            reason = f"Upstream requirements and wheel availability on CI Python: {', '.join(consumers)}"
        yield (
            name,
            PYTHON_INPUTS[label],
            old.get(name, ""),
            info["version"],
            selected,
            reason,
            info["url"],
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", help="Git revision before this update")
    parser.add_argument("output", type=Path)
    parser.add_argument("cache", type=Path, help="Disposable registry metadata cache")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    graphs = load_graphs(args.baseline)
    registry = collect_metadata(graphs, args.cache)
    for label, (old, new) in graphs.items():
        if label == "deno":
            rows = deno_rows(old, new, registry["npm"])
        elif label.startswith("python"):
            rows = python_rows(label, old, new, registry["pypi"])
        else:
            rows = npm_rows(old, new, registry["npm"])
        with (args.output / f"{label}.csv").open("w", newline="") as output:
            writer = csv.writer(output, lineterminator="\n")
            writer.writerow(FIELDS)
            writer.writerows(rows)


if __name__ == "__main__":
    main()
