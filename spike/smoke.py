"""Run the reservation scenario with Gno's in-memory chain at v1.8.0."""

import argparse
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path


HERE = Path(__file__).resolve().parent
MODULES = ("treasury", "maintenance", "reimbursements")
PREFIX = "gno.land/r/sharedbudget/shared_budget_spike"
TX = "-chainid tendermint_test -gas-wanted 40000000 -gas-fee 400000ugnot"
SPONSOR = "$test1_user_addr"
REIMBURSEMENTS = "$reimburse_user_addr"


def scenario():
    treasury = f"{PREFIX}/treasury/v1"
    maintenance = f"{PREFIX}/maintenance/v1"
    reimbursements = f"{PREFIX}/reimbursements/v1"
    call = f"gnokey maketx call {TX}"
    open_budget = (
        f"{call} -pkgpath {treasury} -func Open "
        f"-args {SPONSOR} -args {REIMBURSEMENTS}"
    )
    reserve_maintenance = f"{call} -pkgpath {maintenance} -func Reserve -args {SPONSOR}"
    reserve_reimbursements = f"{call} -pkgpath {reimbursements} -func Reserve -args {SPONSOR}"
    render = f'gnokey query vm/qrender -data "{treasury}:{SPONSOR}"'
    lines = ["adduser reimburse", "gnoland start", ""]

    def step(command, expected, *, fails=False):
        lines.append(f"! {command}" if fails else command)
        lines.append(f"{'stderr' if fails else 'stdout'} '{expected}'")
        lines.append("")

    for module in MODULES:
        step(
            f"gnokey maketx addpkg {TX} -pkgdir $WORK/{module} "
            f"-pkgpath {PREFIX}/{module}/v1 test1",
            "OK!",
        )

    step(f"{open_budget} -send 900000ugnot test1", "attach exactly 1000000ugnot", fails=True)
    step(f"{open_budget} -send 1000000ugnot test1", "OK!")
    step(
        f"{call} -pkgpath {treasury} -func Reserve -args {SPONSOR} "
        f"-args {SPONSOR} -args 1 -args 600000 test1",
        "unregistered policy realm",
        fails=True,
    )
    step(f"{reserve_maintenance} -args 1 -args 600000 test1", "400000 int64")
    step(f"{reserve_reimbursements} -args 1 -args 300000 test1", "caller is not the lane operator", fails=True)
    step(f"{reserve_reimbursements} -args 1 -args 300001 reimburse", "invalid item ID or amount", fails=True)
    step(f"{reserve_reimbursements} -args 1 -args 300000 reimburse", "100000 int64")
    step(f"{reserve_reimbursements} -args 1 -args 1 reimburse", "item already reserved", fails=True)
    step(f"{reserve_reimbursements} -args 2 -args 210000 reimburse", "lane cap exceeded", fails=True)
    step(
        f"{call} -simulate skip -pkgpath {reimbursements} -func Reserve "
        f"-args {SPONSOR} -args 2 -args 200000 reimburse",
        "shared balance exceeded",
        fails=True,
    )
    lines += [
        render,
        "stdout 'Available: 100000 ugnot'",
        "stdout 'Maintenance reserved: 600000 ugnot'",
        "stdout 'Reimbursements reserved: 300000 ugnot'",
        "",
    ]
    step(f"{call} -pkgpath {treasury} -func Close test1", "OK!")
    lines += ['stdout \'"denom":"ugnot","amount":1000000\'', ""]
    step(render, "Closed. Deposit refunded.")
    step(f"{call} -pkgpath {treasury} -func Close test1", "budget is closed", fails=True)
    step(f"{reserve_maintenance} -args 2 -args 1000 test1", "budget is closed", fails=True)

    for module in MODULES:
        for filename in ("gnomod.toml", f"{module}.gno"):
            lines.append(f"-- {module}/{filename} --")
            lines.append((HERE / module / filename).read_text(encoding="utf-8").rstrip())
    return "\n".join(lines) + "\n"


def run_integration(root, archive, prefix="shared_budget_"):
    root = root.resolve()
    testdata = root / "gno.land/pkg/integration/testdata"
    if not testdata.is_dir():
        raise ValueError(f"integration testdata directory missing in {root}")

    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", newline="\n", prefix=prefix,
        suffix=".txtar", dir=testdata, delete=False,
    ) as handle:
        handle.write(archive)
        fixture = Path(handle.name)

    try:
        with tempfile.TemporaryDirectory(prefix="shared-budget-smoke-") as scratch:
            options = []
            if os.name == "nt":
                # v1.8.0 joins an ABCI route with a filesystem separator here.
                harness = testdata.parent / "testscript_gnoland.go"
                code = harness.read_text(encoding="utf-8")
                original = "accountPath := filepath.Join(path, account.GetAddress().String())"
                if original in code:
                    patched = Path(scratch) / harness.name
                    patched.write_text(
                        code.replace(original, 'accountPath := path + "/" + account.GetAddress().String()', 1),
                        encoding="utf-8",
                    )
                    overlay = Path(scratch) / "overlay.json"
                    overlay.write_text(
                        json.dumps({"Replace": {str(harness): str(patched)}}), encoding="utf-8",
                    )
                    options = ["-overlay", str(overlay)]

            result = subprocess.run(
                [
                    "go", "test", *options, "./gno.land/pkg/integration",
                    "-run", f"^TestTestdata/{re.escape(fixture.stem)}$", "-count=1", "-v",
                ],
                cwd=root,
                env=dict(os.environ, GNOROOT=str(root)),
            )
            return result.returncode
    finally:
        fixture.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gnoroot", type=Path, help="local Gno v1.8.0 source tree")
    try:
        return run_integration(parser.parse_args().gnoroot, scenario())
    except ValueError as err:
        parser.error(str(err))


if __name__ == "__main__":
    raise SystemExit(main())
