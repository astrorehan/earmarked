"""Run Shared Budget Gno unit tests and signed local-chain QA with pinned Gno source."""

import argparse
import os
import subprocess
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gnoroot", type=Path, help="Gno v1.8.0 source tree")
    parser.add_argument("--run", help="Go test selection, e.g. TestLedgerModel/seed_42 or TestTransactionCosts")
    args = parser.parse_args()
    gno_root = args.gnoroot.resolve()
    if not (gno_root / "gnovm/stdlibs").is_dir() or not (gno_root / "go.mod").is_file():
        parser.error(f"expected a Gno source tree at {gno_root}")

    repo_root = Path(__file__).resolve().parent.parent
    tests = sorted((repo_root / "tests/gnoland").glob("*_test.go"))
    selection = ["-run", args.run] if args.run else []
    return subprocess.run(
        ["go", "test", "-v", "-count=1", *selection, *map(str, tests)],
        cwd=gno_root,
        env=dict(os.environ, GNOROOT=str(gno_root), SHARED_BUDGET_QA_ROOT=str(repo_root)),
    ).returncode


if __name__ == "__main__":
    raise SystemExit(main())
