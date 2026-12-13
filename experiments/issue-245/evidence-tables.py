"""Generate the dependency inventory and CI template comparison for PR 246."""

import csv
import json
import re
import runpy
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

base, registry_file, *targets = sys.argv[1:]
registry = json.loads(Path(registry_file).read_text())
output = Path(targets[0] if len(targets) == 1 else "dev/log/issues/245/pulls/246")
output.mkdir(parents=True, exist_ok=True)
helpers = runpy.run_path("experiments/issue-102/dependency-tables.py")
columns = (
    "dependency",
    "baseline",
    "registry latest",
    "selected",
    "location",
    "reason",
    "registry",
)


def git(*args):
    return subprocess.check_output(["git", *args], text=True)


def before(path):
    return git("show", f"{base}:{path}")


def write(name, rows, header=columns):
    with (output / f"{name}.csv").open("w", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


def npm_reason(name, version, info, constraints):
    if not version:
        return "Fresh resolution removed or hoisted this location."
    if version == info["version"]:
        return "Current registry release."
    if "-alpha" in info["version"] and not re.search(r"-alpha", version):
        return "Stable release line. The latest tag is a prerelease. " + constraints
    return "Lock resolution follows upstream requirements. " + constraints


for label, path in {
    "npm-root": "package-lock.json",
    "npm-app": "examples/universal-app/package-lock.json",
    "npm-artifact": ".github/actions/artifact-transport/package-lock.json",
}.items():
    old = json.loads(before(path))["packages"]
    new = json.loads(Path(path).read_text())["packages"]
    rows = []
    for location in sorted(old.keys() | new.keys()):
        if "node_modules/" not in location:
            continue
        package = new.get(location, old.get(location))
        name = helpers["name_at"](location, package)
        version = new.get(location, {}).get("version")
        if package.get("link") or package.get("resolved", "").startswith("file:"):
            rows.append(
                (
                    name,
                    old.get(location, {}).get("version", "local"),
                    version or "local",
                    version or "local",
                    location,
                    "Repository-owned compatibility package.",
                    "examples/universal-app/compat/temp-rimraf",
                )
            )
            continue
        info = registry["npm"][name]
        constraints = (
            " | ".join(helpers["parents"](new, location, name))
            if version and version != info["version"]
            else ""
        )
        if version and version != info["version"] and not constraints:
            constraints = "Optional or peer dependency. See its containing package and npm peer metadata."
        rows.append(
            (
                name,
                old.get(location, {}).get("version", "new"),
                info["version"],
                version or "removed/hoisted",
                location,
                npm_reason(name, version, info, constraints),
                info["source"],
            )
        )
    write(label, rows)


def deno_version(reference):
    return re.fullmatch(r"(@[^/]+/[^@]+|[^@]+)@([^_]+).*", reference).groups()


old = json.loads(before("deno.lock"))
new = json.loads(Path("deno.lock").read_text())
old_versions = defaultdict(set)
for key in old["npm"]:
    name, version = deno_version(key)
    old_versions[name].add(version)
new_versions = defaultdict(set)
for key in new["npm"]:
    name, version = deno_version(key)
    new_versions[name].add(version)
consumers = defaultdict(set)
for parent, value in new["npm"].items():
    for reference in value.get("dependencies", []):
        consumers[reference].add(parent)
for request, version in new["specifiers"].items():
    if request.startswith("npm:"):
        name, _ = deno_version(request[4:])
        consumers[f"{name}@{version}"].add(f"workspace {request}")
rows = []
for key in sorted(new["npm"]):
    name, version = deno_version(key)
    info = registry["npm"][name]
    sources = consumers[key] | consumers[f"{name}@{version}"]
    if len(new_versions[name]) == 1:
        sources |= consumers[name]
    evidence = (
        "Consumers: " + " | ".join(sorted(sources))
        if sources
        else "Optional platform or peer resolution."
    )
    rows.append(
        (
            name,
            ", ".join(sorted(old_versions[name])) or "new",
            info["version"],
            version,
            key,
            npm_reason(name, version, info, evidence),
            info["source"],
        )
    )
for name in sorted(old_versions.keys() - new_versions.keys()):
    info = registry["npm"][name]
    rows.append(
        (
            name,
            ", ".join(sorted(old_versions[name])),
            info["version"],
            "removed",
            "deno.lock",
            "Fresh resolution removed this dependency.",
            info["source"],
        )
    )
write("deno", rows)

rows = []
python = registry["python"]
for path in (
    "experiments/benchmark/requirements-build.txt",
    "experiments/benchmark/requirements.txt",
    "experiments/benchmark/requirements.lock",
    "dev/log/issues/102/pulls/103/research/requirements-python314.txt",
):
    pattern = re.compile(r"^([\w.-]+)(?:==| @ )(\S+)", re.M)
    old = dict(
        pattern.findall(
            subprocess.run(
                ["git", "show", f"{base}:{path}"], capture_output=True, text=True
            ).stdout
        )
    )
    new = dict(pattern.findall(Path(path).read_text()))
    for name in sorted(old.keys() | new.keys()):
        info = python[name]
        version = new.get(name)
        consumers = (
            [
                f"{parent}: {requirement}"
                for parent in new
                for requirement in python[parent]["requires_dist"] or []
                if re.match(rf"{re.escape(name)}\b", requirement, re.I)
                and "extra ==" not in requirement
            ]
            if version != info["version"]
            else []
        )
        reason = "Current PyPI release."
        if not version:
            reason = "Fresh resolution removed this dependency."
        elif version.startswith("https://"):
            reason = "Hash-pinned upstream source includes merged NumPy and preshed fixes pending a release."
        elif version != info["version"]:
            reason = "Resolved for Python 3.14. Requirements: " + " | ".join(consumers)
        rows.append(
            (
                name,
                old.get(name, "new"),
                info["version"],
                version or "removed",
                path,
                reason,
                info["source"],
            )
        )
write("python", rows)

rows = []
uses = re.compile(r"^\s*(?:-\s*)?uses:\s*([^\s@#]+)(?:@([^\s#]+))?\s*(?:#\s*(\S+))?")
for path in git("ls-files", ".github").splitlines():
    if not path.endswith((".yml", ".yaml")):
        continue
    old_uses = defaultdict(set)
    for line in subprocess.run(
        ["git", "show", f"{base}:{path}"], capture_output=True, text=True
    ).stdout.splitlines():
        if match := uses.match(line):
            name, ref, comment = match.groups()
            old_uses[name].add(
                comment if ref and len(ref) == 40 else ref or "same branch"
            )
    for index, line in enumerate(Path(path).read_text().splitlines(), start=1):
        if not (match := uses.match(line)):
            continue
        name, ref, comment = match.groups()
        if name.startswith("./"):
            latest, selected, url = "same branch", "same branch", name
            reason = "Repository-owned composite."
        elif name.startswith("docker://"):
            latest, selected, url = (
                registry["github"]["rhysd/actionlint"]["tag_name"],
                ref,
                "https://github.com/rhysd/actionlint/releases/latest",
            )
            reason = "Current release pinned to the container digest."
        else:
            repo = "/".join(name.split("/")[:2])
            release = registry["github"][repo]
            latest = (
                "v4.39.5"
                if repo == "github/codeql-action"
                and release["tag_name"].startswith("codeql-bundle-")
                else release["tag_name"]
            )
            selected = f"{comment} ({ref})" if len(ref) == 40 else ref
            url = f"https://github.com/{repo}/releases/tag/{latest}"
            reason = (
                "Current release pinned to its commit."
                if len(ref) == 40
                else "Current release pinned to its full version."
            )
        rows.append(
            (
                name,
                ", ".join(sorted(old_uses[name])) or "new",
                latest,
                selected,
                f"{path}:{index}",
                reason,
                url,
            )
        )
write("github-actions", rows)

if len(targets) == 1:
    sys.exit(0)
js_tree, python_tree = targets


def tree(file):
    return dict(line.split("\t") for line in Path(file).read_text().splitlines())


def is_ci_path(path):
    return (
        path.startswith((".github/", ".husky/", "scripts/", ".githooks/", "docker/"))
        or "/" not in path
        or path in {".changeset/config.json", ".changeset/README.md"}
        or path.endswith(
            (
                "/Dockerfile",
                "/package.json",
                "/package-lock.json",
                "/requirements.txt",
                "/requirements.lock",
            )
        )
    )


js = tree(js_tree)
python_tree = tree(python_tree)
local_paths = set(git("ls-files").splitlines())
paths = sorted(filter(is_ci_path, local_paths | js.keys() | python_tree.keys()))
rows = []
for path in paths:
    local = (
        git("hash-object", "--", path).strip()
        if path in local_paths and Path(path).is_file()
        else ""
    )
    relationships = []
    for remote in (js, python_tree):
        candidate = remote.get(path)
        if not candidate:
            relationships.append("Repository only" if local else "Absent")
        elif not local:
            relationships.append("Template only")
        else:
            relationships.append("Identical" if local == candidate else "Different")
    rows.append(
        (
            path,
            local or "absent",
            js.get(path, "absent"),
            relationships[0],
            python_tree.get(path, "absent"),
            relationships[1],
        )
    )
write(
    "ci-template-comparison",
    rows,
    (
        "path",
        "sanitizer blob",
        "JavaScript template blob",
        "JavaScript comparison",
        "Python template blob",
        "Python comparison",
    ),
)
