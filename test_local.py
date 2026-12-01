"""Exercise Shared Budget v3 on Gno's in-memory integration node."""

import argparse
import hashlib
import re
import tomllib
from pathlib import Path

from spike.smoke import run_integration


ROOT = Path(__file__).resolve().parent
CONTRACTS = ROOT / "contracts"
MODULES = ("budget", "treasury", "maintenance", "reimbursements", "optimistic")
DEPENDENCIES = ("nt/avl/v0", "nt/ufmt/v0", "nt/svg/v0", "nt/mdalert/v0", "moul/txlink/v0")
TX_FEE = 50_000
ROOT_ARGS = f"-chainid tendermint_test -gas-wanted 40000000 -gas-fee {TX_FEE}ugnot"
DEPLOY_ARGS = "-chainid tendermint_test -gas-wanted 80000000 -gas-fee 100000ugnot"
TEST_BALANCE = 10_000_000
TEST_NAMESPACE = "sharedbudget"
# Gno derives this address from the fixture path gno.land/r/sharedbudget/shared_budget/treasury/v3.
TREASURY_ADDRESS = "g1x42m59lz6gulmfctgqddxpng2fhr80pxzskxzt"


def proof_digest(program, lane, item):
    material = f"synthetic-fixture\n{program}\n{lane}\n{item}\n"
    return hashlib.sha256(material.encode()).hexdigest()


def evidence(program, lane, item):
    proof = proof_digest(program, lane, item)
    material = f"shared-budget/v1\n{program}\n{lane}\n{item}\n{proof}\n"
    return hashlib.sha256(material.encode()).hexdigest()


def scenario():
    dirs = {name: CONTRACTS / name for name in MODULES}
    dirs["custom_policy"] = ROOT / "examples" / "custom_policy"
    onyx_paths = {
        name: tomllib.loads((directory / "gnomod.toml").read_text(encoding="utf-8"))["module"]
        for name, directory in dirs.items()
    }
    namespace = onyx_paths["treasury"].split("/")[2]
    old_namespace = f"/{namespace}/shared_budget/"
    new_namespace = f"/{TEST_NAMESPACE}/shared_budget/"
    paths = {name: path.replace(old_namespace, new_namespace) for name, path in onyx_paths.items()}
    accounts = (
        "coordinator", "reviewer1", "reviewer2", "reviewer3", "reviewer4", "clerk", "finance",
        "newclerk", "newfinance", "maintpayee", "expensepayee", "observer", "sponsorb",
        "proposer", "guardian1", "guardian2", "emergencypayee",
    )
    lines = [f"loadpkg gno.land/p/{package}" for package in DEPENDENCIES]
    lines += [
        f"adduser {account} {TEST_BALANCE}ugnot" + (",1000uother" if account == "sponsorb" else "")
        for account in accounts
    ]
    lines += [f"adduser feepayee {TX_FEE}ugnot", "gnoland start", ""]

    def check(command, *expected, error=None, patterns=()):
        lines.append(f"! {command}" if error else command)
        if error:
            lines.append(f"stderr '{re.escape(error)}'")
        else:
            for value in expected:
                lines.append(f"stdout '{re.escape(str(value))}'")
            for pattern in patterns:
                lines.append(f"stdout '{pattern}'")
        lines.append("")

    def arg(value):
        text = str(value)
        if text.startswith("$"):
            return text
        return "'" + text.replace("'", "''") + "'"

    def tx(module, actor, function, *args, expected=(), error=None, send=None, patterns=()):
        flags = f" -send {send}" if send else ""
        if error:
            flags += " -simulate skip"
        values = "".join(f" -args {arg(value)}" for value in args)
        check(
            f"gnokey maketx call {ROOT_ARGS} -pkgpath {paths[module]}"
            f" -func {function}{values}{flags} {actor}",
            "OK!", *expected, error=error, patterns=patterns,
        )

    def render(module, suffix, *expected):
        check(f"gnokey query vm/qrender -data '{paths[module]}:{suffix}'", *expected)

    def qeval(module, expression, pattern):
        # The testscript gnokey adapter strips double quotes from arguments.
        literal_expression = expression.replace('"', '`')
        check(f"gnokey query vm/qeval -data '{paths[module]}.{literal_expression}'", patterns=(pattern,))

    def is_true(expression, module="treasury"):
        qeval(module, expression, r"\(true bool\)")

    def balance(cash, outstanding):
        qeval("treasury", "GetTreasuryBalance()", rf"\({cash} int64\)\s+\({outstanding} int64\)")

    def ledger(program, funded, available, reserved, claimable, paid, status="active"):
        assert funded == available + reserved + claimable + paid
        view = f"GetProgram({program})"
        fields = ("Funded", "Available", "Reserved", "Claimable", "Paid")
        amounts = (funded, available, reserved, claimable, paid)
        parts = [f"{view}.Balance.{field} == {amount}" for field, amount in zip(fields, amounts)]
        is_true(" && ".join([f'{view}.Status == "{status}"', *parts]))

    def spend(program, lane, amount, allowed, **fields):
        expression = f'CheckSpend({program}, "{lane}", {amount})'
        parts = [f"{expression}.Allowed == {str(allowed).lower()}"]
        for field, value in fields.items():
            literal = f'"{value}"' if isinstance(value, str) else value
            parts.append(f"{expression}.{field} == {literal}")
        is_true(" && ".join(parts))

    def create(actor, title, floor, period, issue, max_hold):
        tx("treasury", actor, "CreateProgram", title, floor, period, issue, max_hold)

    def add_policy(actor, program, lane, module, period_cap, item_cap, priority=False, **checks):
        tx(
            "treasury", actor, "AddPolicy", program, lane, paths[module], period_cap, item_cap,
            str(priority).lower(), **checks,
        )

    def configure_maintenance(sponsor, program):
        tx(
            "maintenance", sponsor, "Configure", program, "maintenance", "$coordinator_user_addr",
            "$reviewer1_user_addr", "$reviewer2_user_addr", "$reviewer3_user_addr",
        )

    def submit(module, name, actor, lane, program, item, recipient, amount, hold, memo, **checks):
        tx(
            module, actor, name, program, "$" + recipient + "_user_addr",
            amount, hold, proof_digest(program, lane, item), memo, **checks,
        )

    def milestone(program, item, recipient, amount, hold, memo, **checks):
        submit("maintenance", "SubmitMilestone", "coordinator", "maintenance",
               program, item, recipient, amount, hold, memo, **checks)

    def expense(program, item, recipient, amount, hold, memo, actor="clerk", **checks):
        submit("reimbursements", "SubmitExpense", actor, "reimbursements",
               program, item, recipient, amount, hold, memo, **checks)

    def proposal(program, item, recipient, amount, hold, memo, **checks):
        submit("optimistic", "Propose", "proposer", "emergency",
               program, item, recipient, amount, hold, memo, **checks)

    def vote(program, item, reviewer, approve=True, **checks):
        tx("maintenance", reviewer, "Vote", program, item, evidence(program, "maintenance", item),
           str(approve).lower(), **checks)

    def decide(program, item, officer, approve=True, **checks):
        tx("reimbursements", officer, "Decide", program, item, evidence(program, "reimbursements", item),
           str(approve).lower(), **checks)

    def advance(count):
        lines.extend(["gnoland wait-for-new-block"] * count)
        lines.append("")

    def assert_period_usage(program, lane, period, amount):
        qeval("treasury", f'GetLanePeriodUsage({program}, "{lane}", {period})', rf"\({amount} int64\)")

    def assert_item(program, lane, item, status, period):
        expression = f'GetReservation({program}, "{lane}", {item})'
        is_true(f'{expression}.Status == "{status}" && {expression}.Period == {period}')

    for name in dirs:
        check(f"gnokey maketx addpkg {DEPLOY_ARGS} -pkgdir $WORK/{name} -pkgpath {paths[name]} test1", "OK!")

    lines.append("# Open a 1 GNOT program with three policies and a 0.10 GNOT protected floor")
    tx("treasury", "test1", "CreateProgram", "Invalid", 0, 20, 2**63-1, 20,
       error="program durations cannot exceed 2147483647 blocks")
    create("test1", "Village operations", 100_000, 120, 400, 180)
    tx("treasury", "test1", "AddPolicy", 1, "invalid", "gno.land/r/demo/policy_/v1", 100, 100, "false",
       error="expected a versioned policy realm path")
    add_policy("test1", 1, "maintenance", "maintenance", 800_000, 650_000, expected=("PolicyAdded",))
    add_policy("test1", 1, "reimbursements", "reimbursements", 500_000, 350_000)
    add_policy("test1", 1, "emergency", "optimistic", 400_000, 300_000, priority=True)
    tx("treasury", "test1", "Open", 1, send="1000000ugnot", error="all policies must be registered before opening")
    tx("treasury", "observer", "RegisterPolicy", 1, "maintenance", error="caller is not the pinned policy for this lane")
    tx("maintenance", "test1", "Configure", 1, "reimbursements", "$coordinator_user_addr",
       "$reviewer1_user_addr", "$reviewer2_user_addr", "$reviewer3_user_addr",
       error="caller is not the pinned policy for this lane")
    configure_maintenance("test1", 1)
    tx("reimbursements", "test1", "Configure", 1, "reimbursements", "$clerk_user_addr", "$finance_user_addr")
    tx("optimistic", "test1", "Configure", 1, "emergency", "$proposer_user_addr", "$guardian1_user_addr",
       "$guardian2_user_addr", 8, expected=("PolicyRegistered",))
    tx("treasury", "test1", "Open", 1, error="attach a positive amount of ugnot")
    ledger(1, 0, 0, 0, 0, 0, status="draft")
    tx("treasury", "test1", "Open", 1, send="1000000ugnot")
    balance(1_000_000, 1_000_000)
    is_true("len(GetProgram(1).Policies) == 3 && GetProgram(1).Policies[2].CanBreachFloor")
    spend(1, "maintenance", 100_000, True, PoolRoom=900_000, MaxAllowed=650_000)
    spend(1, "reimbursements", 100_000, True, PoolRoom=900_000, MaxAllowed=350_000)
    spend(1, "emergency", 100_000, True, PoolRoom=1_000_000, MaxAllowed=300_000)
    render("treasury", "", "Program Directory", "Total value locked", "Village operations", "$help&func=CreateProgram")
    render("treasury", 1, "Village operations", "data:image/svg+xml;base64,", "Protected reserve floor", "100,000 ugnot")
    render("treasury", "1/check/reimbursements/100000", "Spending Check", "PASS", "Period budget", "Compare amounts")

    lines.append("# Ordinary lanes protect the last 100,000 ugnot and emergencies can use it")
    tx("treasury", "observer", "Reserve", 1, "$observer_user_addr", 1, 500, "Unauthorized",
       error="caller is not a pinned policy realm")
    milestone(1, 1, "maintpayee", 600_000, 181, "Long hold", error="deadline outside reservation window")
    expense(1, 1, "finance", 300_000, 120, "Self approval", error="finance officer cannot be the recipient")
    expense(1, 1, "expensepayee", 350_001, 120, "Too large", error="item cap exceeded")
    milestone(1, 1, "maintpayee", 600_000, 130, "Replace bridge deck", expected=("(1 int64)", "(400000 int64)"))
    expense(1, 1, "expensepayee", 300_000, 120, "Utility invoice", expected=("(1 int64)", "(100000 int64)"))
    spend(1, "reimbursements", 100_000, False, BindingConstraint="reserve_floor", PoolRoom=0, Shortfall=100_000)
    spend(1, "reimbursements", 200_000, False, BindingConstraint="shared_balance", MaxAllowed=0)
    spend(1, "emergency", 100_000, True, MaxAllowed=100_000)
    render("treasury", "1/check/reimbursements/100000", "FAIL", "Reserve floor limits this reservation", "Shared available")
    render("treasury", "1/check/reimbursements/200000", "FAIL", "Shared available balance limits", "200,000 ugnot")
    expense(1, 2, "expensepayee", 100_000, 80, "Floor protected", error="reserve floor exceeded")
    expense(1, 2, "expensepayee", 200_000, 80, "Cash shortfall", error="shared balance exceeded")
    render("reimbursements", "1/2", "Expense not found")
    render("treasury", "1/reimbursements/1", "Utility invoice", "| Status | reserved")
    proposal(1, 1, "emergencypayee", 100_000, 45, "Emergency pump hire", expected=("(1 int64)", "(0 int64)"))
    ledger(1, 1_000_000, 0, 1_000_000, 0, 0)
    render("optimistic", "1/1", "Challenge ends at block", "$help&func=Veto")
    tx("optimistic", "guardian1", "Veto", 1, 1, "Supplier duplicated", expected=("OptimisticVetoed",))
    render("optimistic", "1/1", "Vetoed by", "Supplier duplicated", "rejected")
    assert_period_usage(1, "emergency", 0, 0)
    proposal(1, 2, "emergencypayee", 100_000, 45, "Restore water supply", expected=("(2 int64)", "(0 int64)"))
    tx("optimistic", "observer", "Settle", 1, 2, error="challenge window is still open")
    advance(8)
    render("optimistic", "1/2", "Anyone can", "$help&func=Settle")
    tx("optimistic", "guardian2", "Veto", 1, 2, "Challenge ended", error="challenge window has ended")
    tx("optimistic", "observer", "Settle", 1, 2, expected=("OptimisticSettled",))
    is_true("GetProposal(1, 2).Settled", module="optimistic")

    lines.append("# Quorum and dual control create claims, while deadlock and cancel release the reservation")
    vote(1, 1, "reviewer1", expected=("reserved",))
    vote(1, 1, "reviewer1", error="reviewer already voted")
    vote(1, 1, "reviewer2", expected=("approved",))
    render("maintenance", "1/1", "Current address", "| approved |", "Replace bridge deck")
    decide(1, 1, "clerk", error="only the finance officer")
    decide(1, 1, "finance", expected=("approved",))
    ledger(1, 1_000_000, 0, 0, 1_000_000, 0)
    tx("treasury", "observer", "Fund", 1, send="300000ugnot", error="only the program sponsor")
    tx("treasury", "test1", "Fund", 1, send="300000ugnot")
    balance(1_300_000, 1_300_000)

    milestone(1, 2, "reviewer3", 120_000, 120, "Reviewer is recipient", expected=("(2 int64)",))
    vote(1, 2, "reviewer3", error="recipient cannot review their own milestone")
    vote(1, 2, "reviewer1", expected=("reserved",))
    vote(1, 2, "reviewer2", approve=False, expected=("rejected", "MilestoneDeadlocked"))
    assert_item(1, "maintenance", 2, "rejected", 0)
    assert_period_usage(1, "maintenance", 0, 600_000)
    ledger(1, 1_300_000, 300_000, 0, 1_000_000, 0)
    milestone(1, 3, "maintpayee", 50_000, 60, "Cancel this order", expected=("(3 int64)",))
    tx("maintenance", "coordinator", "CancelMilestone", 1, 3, expected=("Canceled",))
    assert_item(1, "maintenance", 3, "canceled", 0)
    tx("maintenance", "test1", "RotateReviewer", 1, 0, "$reviewer4_user_addr", expected=("ReviewerRotated",))

    expense(1, 2, "expensepayee", 100_000, 80, "Duplicate invoice", expected=("(2 int64)",))
    tx("reimbursements", "test1", "RotateRoles", 1, "$newclerk_user_addr", "$newfinance_user_addr",
       expected=("RolesRotated",))
    tx("reimbursements", "clerk", "CancelExpense", 1, 2, error="only the expense clerk can cancel")
    tx("reimbursements", "newclerk", "CancelExpense", 1, 2)
    assert_item(1, "reimbursements", 2, "canceled", 0)
    expense(1, 3, "expensepayee", 40_000, 80, "Rejected invoice", actor="newclerk", expected=("(3 int64)",))
    decide(1, 3, "finance", error="only the finance officer")
    decide(1, 3, "newfinance", approve=False, expected=("rejected",))
    assert_period_usage(1, "reimbursements", 0, 300_000)
    tx("treasury", "test1", "UpdateReserveFloor", 1, 200_000, expected=("ReserveFloorUpdated",))
    spend(1, "reimbursements", 100_000, True, PoolRoom=100_000)

    lines.append("# Expiry releases an unresolved hold and anyone can then finalize")
    milestone(1, 4, "maintpayee", 50_000, 14, "Short work order")
    vote(1, 4, "reviewer1", error="only a registered maintenance reviewer can vote")
    vote(1, 4, "reviewer4", expected=("reserved",))
    tx("treasury", "observer", "Expire", 1, "maintenance", 4, error="reservation has not reached its deadline")
    tx("treasury", "test1", "CloseIssuance", 1)
    tx("treasury", "observer", "FinalizeClose", 1, error="program still has active reservations")
    advance(14)
    render("treasury", "1/maintenance/4", "$help&func=Expire")
    tx("treasury", "observer", "Expire", 1, "maintenance", 4)
    render("treasury", 1, "$help&func=FinalizeClose")
    tx("treasury", "observer", "FinalizeClose", 1)
    ledger(1, 1_300_000, 0, 0, 1_300_000, 0, status="closed")
    render("treasury", "1/refund/0", "300,000 ugnot", "$help&func=Withdraw")
    tx("treasury", "test1", "PruneClosed", 1, error="no unpaid claims or pending reservations")

    lines.append("# A second sponsor opens an isolated program, rolls periods, and closes")
    create("sponsorb", "Road upkeep", 0, 15, 200, 80)
    add_policy("sponsorb", 2, "maintenance", "maintenance", 200_000, 200_000)
    configure_maintenance("sponsorb", 2)
    tx("treasury", "sponsorb", "Open", 2, send="10ugnot,1uother", error="attach a positive amount of ugnot")
    ledger(2, 0, 0, 0, 0, 0, status="draft")
    tx("treasury", "sponsorb", "Open", 2, send="400000ugnot")
    balance(1_700_000, 1_700_000)
    milestone(2, 1, "maintpayee", 200_000, 23, "Period zero work")
    assert_item(2, "maintenance", 1, "reserved", 0)
    spend(2, "maintenance", 1, False, BindingConstraint="period_cap", PeriodRoom=0)
    milestone(2, 2, "maintpayee", 1, 23, "Period exhausted", error="period cap exceeded")
    advance(15)
    milestone(2, 2, "maintpayee", 200_000, 35, "Period one work", expected=("(2 int64)",))
    assert_item(2, "maintenance", 2, "reserved", 1)
    render("treasury", "2/period/1", "| maintenance | 200,000 ugnot", "/check/maintenance/200000")
    advance(8)
    tx("treasury", "observer", "Expire", 2, "maintenance", 1)
    assert_period_usage(2, "maintenance", 0, 0)
    assert_period_usage(2, "maintenance", 1, 200_000)
    vote(2, 2, "reviewer1", approve=False, expected=("reserved",))
    vote(2, 2, "reviewer2", approve=False, expected=("rejected",))
    ledger(2, 400_000, 400_000, 0, 0, 0)
    tx("treasury", "sponsorb", "CloseIssuance", 2)
    tx("treasury", "observer", "FinalizeClose", 2)
    advance(16)
    view = "GetProgram(2)"
    is_true(f"{view}.CurrentPeriod == {view}.ClosedPeriod && {view}.ClosedPeriod > 0 && "
            f"{view}.ClosedPeriod == ({view}.ClosedHeight - {view}.StartHeight) / {view}.PeriodBlocks")

    lines.append("# Withdraw after closure, verify isolation, and recover locked storage deposit")
    tx("treasury", "observer", "Withdraw", 1, "maintenance", 1, error="claim is payable only to its recipient")
    tx("treasury", "maintpayee", "Withdraw", 1, "maintenance", 1)
    tx("treasury", "expensepayee", "Withdraw", 1, "reimbursements", 1)
    tx("treasury", "emergencypayee", "Withdraw", 1, "emergency", 2)
    tx("treasury", "test1", "Withdraw", 1, "refund", 0)
    tx("treasury", "test1", "Withdraw", 1, "refund", 0, error="claim already paid")
    balance(400_000, 400_000)
    ledger(1, 1_300_000, 0, 0, 0, 1_300_000, status="closed")
    ledger(2, 400_000, 0, 0, 400_000, 0, status="closed")
    render("treasury", 1, "$help&func=PruneClosed")
    tx("treasury", "test1", "PruneClosed", 1, expected=("(9 int64)", "ProgramPruned"),
       patterns=(r"STORAGE DELTA:\s+-[1-9]\d* bytes", r"STORAGE REFUND:\s+[1-9]\d*ugnot"))
    is_true('GetProgram(1).Pruned && len(GetProgram(1).Policies) == 3 && len(ListReservations(1, "maintenance", 0, 20)) == 0')
    assert_period_usage(1, "maintenance", 0, 0)
    render("treasury", "1/maintenance/1", "Reservation records were pruned")
    render("treasury", "1/refund/0", "| Paid | true")
    ledger(1, 1_300_000, 0, 0, 0, 1_300_000, status="closed")
    tx("treasury", "sponsorb", "Withdraw", 2, "refund", 0)
    balance(0, 0)

    lines.append("# A third-party lane settles a micro-grant and issuance closes on schedule")
    create("test1", "Micro-grants", 5_000, 8, 10, 20)
    add_policy("test1", 3, "micro-grants", "custom_policy", 100_000, 80_000)
    tx("custom_policy", "test1", "Configure", 3, "micro-grants", "$coordinator_user_addr")
    tx("treasury", "test1", "Open", 3, send="50000ugnot")
    tx("custom_policy", "coordinator", "ApproveGrant", 3, "$maintpayee_user_addr", 25_000, "Garden supplies",
       expected=("(1 int64)",))
    assert_item(3, "micro-grants", 1, "approved", 0)
    advance(10)
    ledger(3, 50_000, 25_000, 0, 25_000, 0, status="issuance_closed")
    tx("treasury", "test1", "Fund", 3, send="1ugnot", error="program is not accepting funds")
    tx("treasury", "observer", "FinalizeClose", 3)
    tx("treasury", "maintpayee", "Withdraw", 3, "micro-grants", 1)
    tx("treasury", "test1", "Withdraw", 3, "refund", 0)
    balance(0, 0)

    lines.append("# Failed storage payment rolls back a withdrawal and direct transfers stay unallocated")
    create("test1", "Withdrawal retry", 0, 100, 200, 150)
    add_policy("test1", 4, "reimbursements", "reimbursements", 500_000, 350_000)
    tx("reimbursements", "test1", "Configure", 4, "reimbursements", "$clerk_user_addr", "$finance_user_addr")
    tx("treasury", "test1", "Open", 4, send="100ugnot")
    expense(4, 1, "feepayee", 1, 100, "Storage payment")
    decide(4, 1, "finance", expected=("approved",))
    tx("treasury", "feepayee", "Withdraw", 4, "reimbursements", 1, error="storage deposit processing")
    ledger(4, 100, 99, 0, 1, 0)
    is_true('GetClaim(4, "reimbursements", 1).Paid == false')
    balance(100, 100)
    check(f"gnokey maketx send {ROOT_ARGS} -to $feepayee_user_addr -send 200000ugnot test1", "OK!")
    tx("treasury", "feepayee", "Withdraw", 4, "reimbursements", 1)
    check(f"gnokey maketx send {ROOT_ARGS} -to {TREASURY_ADDRESS} -send 123ugnot test1", "OK!")
    balance(222, 99)
    ledger(4, 100, 99, 0, 0, 1)
    spend(4, "reimbursements", 100, False, BindingConstraint="shared_balance", PoolRoom=99)
    tx("treasury", "test1", "CloseIssuance", 4)
    tx("treasury", "observer", "FinalizeClose", 4)
    tx("treasury", "test1", "Withdraw", 4, "refund", 0)
    balance(123, 0)

    for name, directory in dirs.items():
        files = [directory / "gnomod.toml"]
        files += sorted(path for path in directory.glob("*.gno") if not path.name.endswith("_test.gno"))
        for path in files:
            content = path.read_text(encoding="utf-8").replace(old_namespace, new_namespace)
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
