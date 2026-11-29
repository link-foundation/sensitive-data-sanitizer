"""Regression checks for update PRs that scheduled updater status can miss."""

import contextlib
import datetime as dt
import io
import json
import subprocess
import unittest
from unittest.mock import patch

from scripts import check_dependabot_health as health

NOW = dt.datetime(2026, 11, 14, tzinfo=dt.UTC)


def pull(*, age=0, banners=0, login="dependabot[bot]", number=135):
    return {
        "state": "open",
        "user": {"login": login},
        "number": number,
        "created_at": (NOW - dt.timedelta(days=age)).isoformat(),
        "body": health.REBASE_BANNER * banners,
    }


class DependabotHealthTests(unittest.TestCase):
    def test_age_and_rebase_thresholds_are_independent(self):
        cases = [
            (pull(age=14, banners=2), 0),
            (pull(age=15), 1),
            (pull(banners=3), 1),
            (pull(age=15, banners=3), 2),
            (pull(age=99, login="human"), 0),
            ({**pull(age=99), "state": "closed"}, 0),
        ]
        for record, reason_count in cases:
            with self.subTest(record=record):
                stuck = health.find_stuck([record], now=NOW)
                self.assertEqual(len(stuck[0][1]) if stuck else 0, reason_count)

    def test_reads_all_pages(self):
        pages = [[pull()], [pull(number=136, age=99)]]
        result = subprocess.CompletedProcess([], 0, json.dumps(pages))
        with patch.object(health.subprocess, "run", return_value=result) as run:
            records = health.list_pulls("owner/repo")
        self.assertIn("--paginate", run.call_args.args[0])
        self.assertEqual(health.find_stuck(records, now=NOW)[0][0]["number"], 136)

    def test_unavailable_or_malformed_api_fails(self):
        for error in [subprocess.CalledProcessError(1, ["gh"]), ValueError("bad API")]:
            with (
                self.subTest(error=error),
                patch.object(health, "list_pulls", side_effect=error),
                contextlib.redirect_stdout(io.StringIO()) as output,
            ):
                self.assertEqual(health.main(["--repo", "owner/repo"]), 1)
                self.assertIn("Dependabot health scan failed", output.getvalue())


if __name__ == "__main__":
    unittest.main()
