"""Exercise the Shared Budget lifecycle with Gno's in-memory integration node."""

import argparse
import hashlib
import re
import tomllib
from pathlib import Path

from spike.smoke import run_integration


CONTRACTS = Path(__file__).resolve().parent / "contracts"
MODULES = ("budget", "treasury", "maintenance", "reimbursements")
TX_FEE = 50_000
ROOT_ARGS = f"-chainid tendermint_test -gas-wanted 40000000 -gas-fee {TX_FEE}ugnot"
TEST_BALANCE = 10_000_000
WITHDRAW_STORAGE_FEE = 500  # Five bytes at the v1.8.0 integration node's default price.
TEST_NAMESPACE = "sharedbudget"
# Gno derives the address from "pkgPath:" and the fixture's treasury/v2 path.
TREASURY_ADDRESS = "g14gjhvn6u8tm4hsqzuuuj03rnez97fysw599dlr"


def proof_digest(program, lane, item):
    material = f"synthetic-fixture\n{program}\n{lane}\n{item}\n"
    return hashlib.sha256(material.encode()).hexdigest()


def evidence(program, lane, item):
    proof = proof_digest(program, lane, item)
    material = f"shared-budget/v1\n{program}\n{lane}\n{item}\n{proof}\n"
    return hashlib.sha256(material.encode()).hexdigest()


def scenario():
    onyx_paths = {
        name: tomllib.loads((CONTRACTS / name / "gnomod.toml").read_text(encoding="utf-8"))["module"]
        for name in MODULES
    }
    namespace = onyx_paths["treasury"].split("/")[2]
    paths = {
        name: path.replace(f"/{namespace}/shared_budget/", f"/{TEST_NAMESPACE}/shared_budget/")
        for name, path in onyx_paths.items()
    }
    accounts = (
        "coordinator", "reviewer1", "reviewer2", "reviewer3", "clerk",
        "finance", "maintpayee", "expensepayee", "observer", "sponsorb",
    )
    lines = [
        f"adduser {account} {TEST_BALANCE}ugnot" + (",1000uother" if account == "sponsorb" else "")
        for account in accounts
    ]
    lines += [f"adduser feepayee {TX_FEE}ugnot", "gnoland start", ""]

    def check(command, *expected, error=None):
        lines.append(f"! {command}" if error else command)
        if error:
            lines.append(f"stderr '{re.escape(error)}'")
        else:
            for value in expected:
                lines.append(f"stdout '{re.escape(str(value))}'")
        lines.append("")

    def tx(module, actor, function, *args, expected="OK!", error=None, send=None):
        flags = f" -send {send}" if send else ""
        if error:
            flags += " -simulate skip"
        values = "".join(f" -args {arg}" for arg in args)
        check(
            f"gnokey maketx call {ROOT_ARGS} -pkgpath {paths[module]}"
            f" -func {function}{values}{flags} {actor}",
            expected,
            error=error,
        )

    def query_render(module, suffix, *expected):
        check(f"gnokey query vm/qrender -data '{paths[module]}:{suffix}'", *expected)

    def ledger(program, funded, available, reserved, claimable, paid, status="active"):
        if funded != available + reserved + claimable + paid:
            raise ValueError("invalid fixture ledger")
        query_render(
            "treasury", program, f"Status: {status}", f"Funded: {funded} ugnot",
            f"Available: {available} ugnot", f"Reserved: {reserved} ugnot",
            f"Claimable: {claimable} ugnot", f"Paid: {paid} ugnot",
        )

    def read_pair(expression, first, second):
        lines.extend([
            f"gnokey query vm/qeval -data '{paths['treasury']}.{expression}'",
            rf"stdout '\({first} int64\)\s+\({second} int64\)'",
            "",
        ])

    def balance(account, amount):
        check(f"gnokey query bank/balances/${account}_user_addr", f'{amount}ugnot')

    def create(actor, period, issue, max_hold, maintenance_cap=800_000):
        tx(
            "treasury", actor, "CreateProgram", paths["maintenance"], paths["reimbursements"],
            maintenance_cap, maintenance_cap, 500_000, 300_000, period, issue, max_hold,
        )

    def configure(program, sponsor):
        tx(
            "maintenance", sponsor, "Configure", program, "$coordinator_user_addr",
            "$reviewer1_user_addr", "$reviewer2_user_addr", "$reviewer3_user_addr",
        )
        tx("reimbursements", sponsor, "Configure", program, "$clerk_user_addr", "$finance_user_addr")

    def milestone(program, item, recipient, amount, hold, actor="coordinator", **checks):
        tx(
            "maintenance", actor, "SubmitMilestone", program, item, f"${recipient}_user_addr",
            amount, hold, proof_digest(program, "maintenance", item), **checks,
        )

    def expense(program, item, recipient, amount, hold, actor="clerk", **checks):
        tx(
            "reimbursements", actor, "SubmitExpense", program, item, f"${recipient}_user_addr",
            amount, hold, proof_digest(program, "reimbursements", item), **checks,
        )

    def vote(program, item, reviewer, approve=True, **checks):
        tx(
            "maintenance", reviewer, "Vote", program, item, evidence(program, "maintenance", item),
            str(approve).lower(), **checks,
        )

    def decide(program, item, officer, approve=True, **checks):
        tx(
            "reimbursements", officer, "Decide", program, item,
            evidence(program, "reimbursements", item), str(approve).lower(), **checks,
        )

    def advance(count):
        lines.extend(["gnoland wait-for-new-block"] * count)
        lines.append("")

    for name in MODULES:
        check(
            f"gnokey maketx addpkg {ROOT_ARGS} -pkgdir $WORK/{name} -pkgpath {paths[name]} test1",
            "OK!",
        )

    lines.append("# Program 1 setup, two reservations, settlements, and refund")
    tx(
        "treasury", "test1", "CreateProgram", "gno.land/r/demo/policy_/v1", paths["reimbursements"],
        800000, 800000, 500000, 300000, 200, 400, 500,
        error="expected a versioned policy realm path",
    )
    tx(
        "treasury", "test1", "CreateProgram", paths["maintenance"], paths["reimbursements"],
        800000, 800000, 500000, 300000, 200, 9223372036854775807, 500,
        error="program durations cannot exceed 2147483647 blocks",
    )
    create("test1", period=200, issue=400, max_hold=500)
    tx(
        "treasury", "test1", "Open", 1, send="1000000ugnot",
        error="opening requires a draft with both policies registered",
    )
    tx(
        "maintenance", "coordinator", "Configure", 1, "$coordinator_user_addr",
        "$reviewer1_user_addr", "$reviewer2_user_addr", "$reviewer3_user_addr",
        error="only the program sponsor",
    )
    tx(
        "maintenance", "test1", "Configure", 1, "$coordinator_user_addr",
        "$reviewer1_user_addr", "$reviewer1_user_addr", "$reviewer3_user_addr",
        error="reviewers must be distinct",
    )
    configure(1, "test1")
    tx(
        "reimbursements", "test1", "Configure", 1, "$clerk_user_addr", "$finance_user_addr",
        error="unconfigured draft",
    )
    tx("treasury", "test1", "Open", 1, error="attach a positive amount of ugnot")
    ledger(1, 0, 0, 0, 0, 0, status="draft")
    tx("treasury", "test1", "Open", 1, send="1000000ugnot")
    read_pair("GetTreasuryBalance()", 1000000, 1000000)
    tx(
        "treasury", "observer", "Reserve", 1, 1, "$observer_user_addr", 1, 500,
        error="caller is not a pinned policy realm",
    )
    milestone(1, 1, "maintpayee", 600000, 200, actor="observer", error="only the maintenance coordinator")
    milestone(1, 1, "maintpayee", 600000, 501, error="deadline outside reservation window")
    milestone(1, 1, "maintpayee", 600000, 200, expected="400000 int64")
    expense(1, 1, "finance", 300000, 200, error="finance officer cannot be the recipient")
    expense(1, 1, "expensepayee", 300001, 200, error="item cap exceeded")
    expense(1, 1, "expensepayee", 300000, 200, expected="100000 int64")
    expense(1, 1, "expensepayee", 1, 200, error="item ID must be positive and unused")
    expense(1, 2, "expensepayee", 200001, 200, error="period cap exceeded")
    expense(1, 2, "expensepayee", 200000, 200, error="shared balance exceeded")
    ledger(1, 1000000, 100000, 900000, 0, 0)
    query_render("reimbursements", "1/2", "Expense not found")
    decide(1, 1, "clerk", error="only the finance officer")
    tx(
        "reimbursements", "finance", "Decide", 1, 1, evidence(1, "reimbursements", 2), "true",
        error="expense evidence does not match",
    )
    decide(1, 1, "finance", expected="approved")
    ledger(1, 1000000, 100000, 600000, 300000, 0)
    tx("treasury", "observer", "Withdraw", 1, "reimbursements", 1, error="only to its recipient")
    balance("expensepayee", TEST_BALANCE)
    tx("treasury", "expensepayee", "Withdraw", 1, "reimbursements", 1)
    balance("expensepayee", TEST_BALANCE + 300000 - TX_FEE - WITHDRAW_STORAGE_FEE)
    tx("treasury", "expensepayee", "Withdraw", 1, "reimbursements", 1, error="claim already paid")

    vote(1, 1, "reviewer1", expected="reserved")
    ledger(1, 1000000, 100000, 600000, 0, 300000)
    vote(1, 1, "reviewer1", error="reviewer already voted")
    tx(
        "maintenance", "reviewer2", "Vote", 1, 1, evidence(1, "maintenance", 2), "true",
        error="milestone evidence does not match",
    )
    vote(1, 1, "reviewer2", expected="approved")
    query_render("maintenance", "1/1", "Votes in reviewer order: [approved, approved, ]")
    ledger(1, 1000000, 100000, 0, 600000, 300000)
    milestone(1, 2, "reviewer3", 100000, 8)
    vote(1, 2, "reviewer3", error="recipient cannot review their own milestone")
    tx("treasury", "observer", "Expire", 1, "maintenance", 2, error="has not reached its deadline")
    tx("treasury", "test1", "CloseIssuance", 1)
    tx("treasury", "observer", "FinalizeClose", 1, error="still has active reservations")
    expense(1, 3, "expensepayee", 1, 10, error="not accepting reservations")
    advance(8)
    vote(1, 2, "reviewer2", error="no longer open for review")
    tx("treasury", "observer", "Expire", 1, "maintenance", 2)
    tx("treasury", "observer", "Expire", 1, "maintenance", 2, error="reservation is not pending")
    ledger(1, 1000000, 100000, 0, 600000, 300000, status="issuance_closed")
    tx("treasury", "observer", "FinalizeClose", 1)
    ledger(1, 1000000, 0, 0, 700000, 300000, status="closed")

    lines.append("# Open program 2 while program 1 still owes 700,000 ugnot")
    create("sponsorb", period=20, issue=200, max_hold=80, maintenance_cap=200000)
    configure(2, "sponsorb")
    tx("treasury", "sponsorb", "Open", 2, send="1uother", error="attach a positive amount of ugnot")
    tx("treasury", "sponsorb", "Open", 2, send="10ugnot,1uother", error="attach a positive amount of ugnot")
    ledger(2, 0, 0, 0, 0, 0, status="draft")
    tx("treasury", "sponsorb", "Open", 2, send="400000ugnot")
    read_pair("GetTreasuryBalance()", 1100000, 1100000)

    tx("treasury", "test1", "Withdraw", 1, "refund", 0)
    query_render("treasury", "1/refund/0", "Amount: 100000 ugnot", "Paid: true")
    balance("maintpayee", TEST_BALANCE)
    tx("treasury", "maintpayee", "Withdraw", 1, "maintenance", 1)
    balance("maintpayee", TEST_BALANCE + 600000 - TX_FEE - WITHDRAW_STORAGE_FEE)
    ledger(1, 1000000, 0, 0, 0, 1000000, status="closed")
    query_render("treasury", "1/maintenance/2", "Status: expired")
    read_pair("GetTreasuryBalance()", 400000, 400000)
    ledger(2, 400000, 400000, 0, 0, 0)

    lines.append("# Program 2 overlapping periods, top-up, policy rejection, and isolation")
    milestone(2, 1, "maintpayee", 200000, 24)
    query_render("treasury", "2/maintenance/1", "Period: 0")
    advance(20)
    milestone(2, 2, "maintpayee", 200000, 35)
    query_render("treasury", "2/maintenance/2", "Period: 1")
    advance(5)
    tx("treasury", "observer", "Expire", 2, "maintenance", 1)
    ledger(2, 400000, 200000, 200000, 0, 0)
    read_pair("GetPeriodUsage(2, 0)", 0, 0)
    read_pair("GetPeriodUsage(2, 1)", 200000, 0)
    query_render("treasury", "2/period/1", "Maintenance used: 200000 ugnot")
    milestone(2, 3, "maintpayee", 1, 20, error="period cap exceeded")
    vote(2, 2, "reviewer1", approve=False, expected="reserved")
    vote(2, 2, "reviewer2", approve=False, expected="rejected")
    ledger(2, 400000, 400000, 0, 0, 0)
    tx("treasury", "observer", "Fund", 2, send="1000ugnot", error="only the program sponsor")
    tx("treasury", "sponsorb", "Fund", 2, send="100000ugnot")
    tx("treasury", "sponsorb", "Fund", 2, send="1uother", error="attach a positive amount of ugnot")
    read_pair("GetTreasuryBalance()", 500000, 500000)
    ledger(2, 500000, 500000, 0, 0, 0)
    ledger(1, 1000000, 0, 0, 0, 1000000, status="closed")
    expense(2, 1, "expensepayee", 100000, 20)
    decide(2, 1, "finance", approve=False, expected="rejected")
    ledger(2, 500000, 500000, 0, 0, 0)
    tx("treasury", "sponsorb", "CloseIssuance", 2)
    tx("treasury", "observer", "FinalizeClose", 2)
    tx("treasury", "sponsorb", "Withdraw", 2, "refund", 0)
    ledger(2, 500000, 0, 0, 0, 500000, status="closed")

    lines.append("# Program 3 automatic issuance cutoff")
    create("test1", period=4, issue=2, max_hold=20)
    configure(3, "test1")
    tx("treasury", "test1", "Open", 3, send="50000ugnot")
    advance(2)
    ledger(3, 50000, 50000, 0, 0, 0, status="issuance_closed")
    tx("treasury", "test1", "Fund", 3, send="1ugnot", error="not accepting funds")
    tx("treasury", "observer", "FinalizeClose", 3)
    tx("treasury", "test1", "Withdraw", 3, "refund", 0)
    read_pair("GetTreasuryBalance()", 0, 0)

    lines.append("# Program 4 failed withdrawal must roll back the bank send and leave a claim")
    create("test1", period=100, issue=200, max_hold=150)
    configure(4, "test1")
    tx("treasury", "test1", "Open", 4, send="100ugnot")
    expense(4, 1, "feepayee", 1, 100)
    decide(4, 1, "finance", expected="approved")
    tx("treasury", "feepayee", "Withdraw", 4, "reimbursements", 1, error="storage deposit processing")
    ledger(4, 100, 99, 0, 1, 0)
    query_render("treasury", "4/reimbursements/1", "Paid: false")
    read_pair("GetTreasuryBalance()", 100, 100)
    check(
        f"gnokey maketx send {ROOT_ARGS} -to $feepayee_user_addr -send 200000ugnot test1",
        "OK!",
    )
    tx("treasury", "feepayee", "Withdraw", 4, "reimbursements", 1)
    ledger(4, 100, 99, 0, 0, 1)
    tx("treasury", "test1", "CloseIssuance", 4)
    tx("treasury", "observer", "FinalizeClose", 4)
    tx("treasury", "test1", "Withdraw", 4, "refund", 0)
    read_pair("GetTreasuryBalance()", 0, 0)

    lines.append("# Program 5 orders competing reservations across the two spending lanes")
    create("test1", period=200, issue=500, max_hold=200)
    configure(5, "test1")
    tx("treasury", "test1", "Open", 5, send="400000ugnot")
    milestone(5, 1, "maintpayee", 300000, 100)
    expense(5, 1, "expensepayee", 300000, 100, error="shared balance exceeded")
    ledger(5, 400000, 100000, 300000, 0, 0)
    vote(5, 1, "reviewer1", approve=False)
    vote(5, 1, "reviewer2", approve=False)
    expense(5, 1, "expensepayee", 300000, 100)
    milestone(5, 2, "maintpayee", 300000, 100, error="shared balance exceeded")
    ledger(5, 400000, 100000, 300000, 0, 0)
    decide(5, 1, "finance", approve=False)
    tx("treasury", "test1", "CloseIssuance", 5)
    tx("treasury", "observer", "FinalizeClose", 5)
    tx("treasury", "test1", "Withdraw", 5, "refund", 0)
    read_pair("GetTreasuryBalance()", 0, 0)

    lines.append("# A direct wallet transfer is outside all program ledgers")
    check(
        f"gnokey maketx send {ROOT_ARGS} -to {TREASURY_ADDRESS} -send 123ugnot test1",
        "OK!",
    )
    read_pair("GetTreasuryBalance()", 123, 0)
    ledger(5, 400000, 0, 0, 0, 400000, status="closed")

    for name in MODULES:
        files = [CONTRACTS / name / "gnomod.toml"]
        files += sorted(path for path in (CONTRACTS / name).glob("*.gno") if not path.name.endswith("_test.gno"))
        for path in files:
            content = path.read_text(encoding="utf-8").replace(
                f"/{namespace}/shared_budget/", f"/{TEST_NAMESPACE}/shared_budget/"
            )
            lines += [f"-- {name}/{path.name} --", content.rstrip()]
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gnoroot", type=Path, help="local Gno v1.8.0 source tree")
    args = parser.parse_args()
    try:
        return run_integration(args.gnoroot, scenario(), prefix="shared_budget_release_")
    except ValueError as error:
        parser.error(str(error))


if __name__ == "__main__":
    raise SystemExit(main())
