"""Reproduce CodeQL's native-module directory lookup with its packaged imp.py."""

import argparse
import importlib.util
import os
import sys
import sysconfig
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("imp_shim", type=Path, help="CodeQL's Python extractor imp.py")
    args = parser.parse_args()

    spec = importlib.util.spec_from_file_location("codeql_imp", args.imp_shim)
    imp = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(imp)

    print("Python", sys.version.split()[0], flush=True)
    for name in ("_json", "_ctypes"):
        print(name, importlib.util.find_spec(name).origin, flush=True)
    print("DESTSHARED", sysconfig.get_config_var("DESTSHARED"), flush=True)
    print("CodeQL lookup", imp.find_module("_json"), flush=True)
    print("CodeQL dynload path", os.path.dirname(imp.find_module("_json")[1]))


if __name__ == "__main__":
    main()
