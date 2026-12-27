"""Exercise manifest discovery and fail-closed auditing without network access."""

import importlib.util
import io
import subprocess
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import Mock, patch

SCRIPT = Path(__file__).resolve().parents[2] / "scripts/audit-python-dependencies.py"
spec = importlib.util.spec_from_file_location("dependency_audit", SCRIPT)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class DependencyAuditTests(unittest.TestCase):
    def setUp(self):
        # Expected failure fixtures must not create real CI error annotations.
        self.output = io.StringIO()
        redirect = redirect_stdout(self.output)
        redirect.__enter__()
        self.addCleanup(redirect.__exit__, None, None, None)

    def test_discovers_every_requirements_surface_and_excludes_raw_evidence(self):
        files = (
            b"experiments/benchmark/requirements.txt\0examples/my app/requirements-dev.txt\0"
            b"dev/log/requirements.txt\0docs/case-studies/x/requirements.txt\0ruff.toml\0"
            + audit.RESEARCH_LOCK.encode()
            + b"\0"
        )
        with patch.object(audit.subprocess, "check_output", return_value=files):
            self.assertEqual(
                audit.discover(),
                [
                    audit.RESEARCH_LOCK,
                    "examples/my app/requirements-dev.txt",
                    "experiments/benchmark/requirements.txt",
                ],
            )

    def test_requires_an_explicit_mapping_for_new_manifest_formats(self):
        for name in (
            "pyproject.toml",
            "setup.py",
            "setup.cfg",
            "Pipfile",
            "Pipfile.lock",
        ):
            with self.subTest(name=name):
                with patch.object(
                    audit.subprocess,
                    "check_output",
                    return_value=f"pkg/{name}\0".encode(),
                ):
                    with self.assertRaisesRegex(
                        ValueError, "Unmapped Python dependency manifest"
                    ):
                        audit.discover()

    def test_resolves_transitive_hashes_without_installing_or_building_packages(self):
        with patch.object(
            audit.subprocess, "run", return_value=subprocess.CompletedProcess([], 0)
        ) as run:
            self.assertEqual(audit.audit(["requirements.txt"]), 0)
        resolve, scan = [call.args[0] for call in run.call_args_list]
        self.assertEqual(resolve[:3], ["uv", "pip", "compile"])
        self.assertIn("--no-build", resolve)
        self.assertIn("--generate-hashes", resolve)
        self.assertEqual(
            resolve[resolve.index("--python-version") + 1],
            (SCRIPT.parents[1] / ".python-version").read_text().strip(),
        )
        self.assertEqual(scan[0], "pip-audit")
        for flag in ("--disable-pip", "--require-hashes"):
            self.assertIn(flag, scan)
        self.assertEqual(resolve[-1], scan[-1])

    def test_resolution_failure_does_not_scan_an_empty_result_or_hide_other_surfaces(
        self,
    ):
        results = [subprocess.CompletedProcess([], status) for status in (1, 0, 0)]
        with patch.object(audit.subprocess, "run", side_effect=results) as run:
            self.assertEqual(audit.audit(["first.txt", "second.txt"]), 1)
        self.assertEqual(
            [call.args[0][0] for call in run.call_args_list], ["uv", "uv", "pip-audit"]
        )

    def test_advisories_and_audit_service_errors_fail_the_gate(self):
        for status in (1, 2):
            with self.subTest(status=status):
                results = [
                    subprocess.CompletedProcess([], code) for code in (0, status)
                ]
                with patch.object(audit.subprocess, "run", side_effect=results):
                    self.assertEqual(audit.audit(["requirements.txt"]), 1)

    def test_audits_committed_transitive_lock_without_building_source_metadata(self):
        with (
            patch.object(audit.Path, "is_file", return_value=True),
            patch.object(
                audit.subprocess, "run", return_value=subprocess.CompletedProcess([], 0)
            ) as run,
        ):
            self.assertEqual(audit.audit(["requirements.txt"]), 0)
        self.assertEqual(run.call_count, 1)
        command = run.call_args.args[0]
        self.assertEqual(command[0], "pip-audit")
        self.assertIn("--require-hashes", command)
        self.assertEqual(command[-1], "requirements.lock")

    def test_audits_the_research_lock_and_installed_benchmark_independently(self):
        source = "https://example.test/presidio.tar.gz"
        lock = (
            f"# source\n# command\npresidio-analyzer @ {source}#subdirectory=analyzer\n"
        )
        dist = Mock(metadata={"Name": "presidio_analyzer"}, version="2.2.366")
        dist.read_text.return_value = (
            f'{{"url": "{source}", "subdirectory": "analyzer"}}'
        )
        with (
            patch.object(audit.Path, "read_text", return_value=lock),
            patch.dict(audit.os.environ, RESEARCH_SITE_PACKAGES="research-site"),
            patch.object(audit.sysconfig, "get_path", return_value="site-packages"),
            patch.object(audit, "distributions", return_value=[dist]),
            patch.object(
                audit.subprocess, "run", return_value=subprocess.CompletedProcess([], 0)
            ) as run,
        ):
            manifests = [audit.RESEARCH_LOCK, str(audit.BENCHMARK_INPUT)]
            self.assertEqual(audit.audit(manifests), 0)
        research, command = [call.args[0] for call in run.call_args_list]
        self.assertEqual(research[0], "pip-audit")
        self.assertIn("--strict", research)
        self.assertEqual(research[-2:], ["--path", "research-site"])
        self.assertEqual(command[0], "pip-audit")
        self.assertIn("--strict", command)
        self.assertEqual(command[-2:], ["--path", "site-packages"])

    def test_missing_research_environment_does_not_skip_its_audit(self):
        with (
            patch.dict(audit.os.environ, RESEARCH_SITE_PACKAGES=""),
            patch.object(audit.subprocess, "run") as run,
        ):
            self.assertEqual(audit.audit([audit.RESEARCH_LOCK]), 1)
        run.assert_not_called()
        self.assertIn("RESEARCH_SITE_PACKAGES", self.output.getvalue())

    def test_fails_if_the_benchmark_isnt_installed_from_the_locked_source(self):
        lock = "# source\n# command\npresidio-analyzer @ https://example.test/source.tar.gz\n"
        dist = Mock(metadata={"Name": "presidio_analyzer"}, version="2.2.366")
        dist.read_text.return_value = None
        with (
            patch.object(audit.Path, "read_text", return_value=lock),
            patch.object(audit, "distributions", return_value=[dist]),
            patch.object(audit.subprocess, "run") as run,
        ):
            self.assertEqual(audit.audit([str(audit.BENCHMARK_INPUT)]), 1)
        run.assert_not_called()
        self.assertIn(
            "Install presidio-analyzer from the locked source", self.output.getvalue()
        )


if __name__ == "__main__":
    unittest.main()
