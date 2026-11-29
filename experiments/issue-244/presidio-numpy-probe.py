"""Smoke-test the configured English model with a disposable NumPy overlay."""

from importlib.metadata import version

import numpy
import numpy.random.mtrand
import spacy
from presidio_analyzer import AnalyzerEngine
from presidio_analyzer.nlp_engine import NlpEngineProvider


def main():
    assert numpy.__version__ == "2.5.5"
    numpy.random.mtrand.RandomState(0).rand()
    model = spacy.load("en_core_web_sm")
    assert len(model("A synthetic email follows.")) > 0
    provider = NlpEngineProvider(
        nlp_configuration={
            "nlp_engine_name": "spacy",
            "models": [{"lang_code": "en", "model_name": "en_core_web_sm"}],
        }
    )
    analyzer = AnalyzerEngine(
        nlp_engine=provider.create_engine(), supported_languages=["en"]
    )
    hits = analyzer.analyze(
        text="Contact fixture@example.com",
        language="en",
        entities=["EMAIL_ADDRESS"],
    )
    assert any(hit.entity_type == "EMAIL_ADDRESS" for hit in hits)
    for package in ("numpy", "spacy", "en-core-web-sm", "presidio-analyzer"):
        print(package, version(package))


if __name__ == "__main__":
    main()
