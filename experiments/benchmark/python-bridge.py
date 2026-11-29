"""Pinned offline baseline scanners, using installed English spaCy model."""

import importlib.metadata
import json
import sys
import tempfile
from pathlib import Path

import scrubadub
from detect_secrets.core.scan import scan_file
from detect_secrets.settings import default_settings
from presidio_analyzer import AnalyzerEngine
from presidio_analyzer.nlp_engine import NlpEngineProvider


def verify_pins():
    manifest = Path(__file__).with_name("requirements.txt").read_text()
    for line in [*manifest.splitlines(), "en-core-web-sm==3.8.0"]:
        if not line or line.startswith("#"):
            continue
        package, separator, pin = line.partition(" @ ")
        if separator:
            dist = importlib.metadata.distribution(package)
            direct = json.loads(dist.read_text("direct_url.json") or "{}")
            url, _, subdirectory = pin.partition("#subdirectory=")
            if (direct.get("url"), direct.get("subdirectory", "")) == (
                url,
                subdirectory,
            ):
                continue
        else:
            package, version = line.split("==")
            if importlib.metadata.version(package) == version:
                continue
        raise RuntimeError("Install the pinned benchmark package " + package)


verify_pins()

nlp = NlpEngineProvider(
    nlp_configuration={
        "nlp_engine_name": "spacy",
        "models": [{"lang_code": "en", "model_name": "en_core_web_sm"}],
    }
).create_engine()
presidio = AnalyzerEngine(nlp_engine=nlp, supported_languages=["en"])
scrubber = scrubadub.Scrubber()
results = {}
for case in json.load(sys.stdin):
    text = case["text"]
    secrets = []
    with tempfile.TemporaryDirectory() as directory, default_settings():
        path = Path(directory) / "case.txt"
        path.write_text(text)
        for secret in scan_file(str(path)):
            value = secret.secret_value
            start = 0
            while value and (start := text.find(value, start)) >= 0:
                secrets.append({"start": start, "end": start + len(value)})
                start += len(value)
    results[case["id"]] = {
        "detect-secrets": secrets,
        "presidio": [
            {"start": r.start, "end": r.end}
            for r in presidio.analyze(text=text, language="en")
        ],
        "scrubadub": [
            {"start": f.beg, "end": f.end} for f in scrubber.iter_filth(text)
        ],
    }
json.dump(results, sys.stdout)
