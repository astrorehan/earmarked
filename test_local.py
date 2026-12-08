"""Exercise Earmarked v6 on Gno's in-memory integration node."""

import argparse
import hashlib
import json
import os
import re
import subprocess
import tempfile
import tomllib
from pathlib import Path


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
        with tempfile.TemporaryDirectory(prefix="earmarked-smoke-") as scratch:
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


ROOT = Path(__file__).resolve().parent
CONTRACTS = ROOT / "contracts"
MODULES = ("budget", "treasury", "maintenance", "reimbursements", "optimistic", "escalation", "deposit", "open_grants", "stipends")
DEPENDENCIES = (
    "gno.land/p/nt/avl/v0", "gno.land/p/nt/ufmt/v0", "gno.land/p/nt/svg/v0",
    "gno.land/p/nt/mdalert/v0", "gno.land/p/moul/txlink/v0", "gno.land/p/nt/grc20/v0",
    "gno.land/r/sys/users", "gno.land/r/sys/users/init",
    # Release 6 binds tokens listed in grc20reg; wugnot registers itself there at genesis.
    "gno.land/r/nt/grc20reg/v0", "gno.land/r/gnoland/wugnot",
)
TX_FEE = 50_000
ROOT_ARGS = f"-chainid tendermint_test -gas-wanted 50000000 -gas-fee {TX_FEE}ugnot"
DEPLOY_ARGS = "-chainid tendermint_test -gas-wanted 200000000 -gas-fee 250000ugnot"
TEST_BALANCE = 10_000_000
TEST_NAMESPACE = "sharedbudget"


def realm_address(path):
    """Derive the chain's g-prefixed Bech32 account for a package path."""
    address = hashlib.sha256(f"pkgPath:{path}".encode()).digest()[:20]
    value = int.from_bytes(address, "big")
    words = [(value >> shift) & 31 for shift in range(155, -1, -5)]
    generators = (0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3)
    checksum = 1
    for word in [ord("g") >> 5, 0, ord("g") & 31, *words, *([0] * 6)]:
        high = checksum >> 25
        checksum = ((checksum & 0x1FFFFFF) << 5) ^ word
        for index, generator in enumerate(generators):
            if (high >> index) & 1:
                checksum ^= generator
    checksum ^= 1
    words.extend((checksum >> shift) & 31 for shift in range(25, -1, -5))
    alphabet = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
    return "g1" + "".join(alphabet[word] for word in words)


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
    dirs["dao_sponsor"] = ROOT / "examples" / "dao_sponsor"
    onyx_paths = {
        name: tomllib.loads((directory / "gnomod.toml").read_text(encoding="utf-8"))["module"]
        for name, directory in dirs.items()
    }
    namespace = onyx_paths["treasury"].split("/")[2]
    old_namespace = f"/{namespace}/earmarked/"
    new_namespace = f"/{TEST_NAMESPACE}/earmarked/"
    paths = {name: path.replace(old_namespace, new_namespace) for name, path in onyx_paths.items()}
    paths["test_token"] = f"gno.land/r/{TEST_NAMESPACE}/earmarked/test_token/v1"
    treasury_address = realm_address(paths["treasury"])
    dao_address = realm_address(paths["dao_sponsor"])
    accounts = (
        "coordinator", "reviewer1", "reviewer2", "reviewer3", "reviewer4", "clerk", "finance",
        "newclerk", "newfinance", "maintpayee", "expensepayee", "observer", "sponsorb",
        "proposer", "guardian1", "guardian2", "emergencypayee",
    )
    lines = [f"loadpkg {package}" for package in DEPENDENCIES]
    lines += [
        f"adduser {account} {TEST_BALANCE}ugnot" + (",1000uother" if account == "sponsorb" else "")
        for account in accounts
    ]
    lines += [
        f"adduser feepayee {TX_FEE + 1}ugnot",
        "genesiscall gno.land/r/sys/users/init Bootstrap",
        f"genesiscall gno.land/r/sys/users/init RegisterUser {TEST_NAMESPACE} $test1_user_addr",
        "genesiscall gno.land/r/sys/users/init RegisterUser bridge-builder $maintpayee_user_addr",
        "gnoland start",
        "",
    ]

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

    def render(module, suffix, *expected, absent=()):
        check(f"gnokey query vm/qrender -data '{paths[module]}:{suffix}'", *expected)
        lines[-1:-1] = [f"! stdout '{re.escape(value)}'" for value in absent]

    def qeval(module, expression, pattern):
        # The testscript gnokey adapter strips double quotes from arguments.
        literal_expression = expression.replace('"', '`')
        check(f"gnokey query vm/qeval -data '{paths[module]}.{literal_expression}'", patterns=(pattern,))

    def is_true(expression, module="treasury"):
        qeval(module, expression, r"\(true bool\)")

    def balance(cash, outstanding):
        qeval("treasury", "GetTreasuryBalance()", rf"\({cash} int64\)\s+\({outstanding} int64\)")

    def asset_balance(asset, cash, outstanding):
        qeval("treasury", f'GetTreasuryAssetBalance("{asset}")', rf"\({cash} int64\)\s+\({outstanding} int64\)")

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

    def create(actor, title, floor, period, issue, max_hold, *, asset="", gov_delay=0):
        tx("treasury", actor, "CreateProgram", title, asset, floor, period, issue, max_hold, gov_delay)

    def add_policy(actor, program, lane, module, period_cap, item_cap, priority=False, **checks):
        tx(
            "treasury", actor, "AddPolicy", program, lane, paths[module], period_cap, item_cap,
            str(priority).lower(), **checks,
        )

    def reviewers_csv(*actors):
        return ",".join(f"${{{actor}_user_addr}}" for actor in actors)

    def configure_maintenance(sponsor, program, lane="maintenance", *, quorum=2, coordinator="coordinator",
                              reviewers=("reviewer1", "reviewer2", "reviewer3")):
        tx(
            "maintenance", sponsor, "Configure", program, lane, f"${coordinator}_user_addr",
            reviewers_csv(*reviewers), quorum,
        )

    def submit(module, name, actor, lane, program, item, recipient, amount, hold, memo, **checks):
        tx(
            module, actor, name, program, lane, "$" + recipient + "_user_addr",
            amount, hold, proof_digest(program, lane, item), memo, **checks,
        )

    def milestone(program, item, recipient, amount, hold, memo, *, lane="maintenance", actor="coordinator", **checks):
        submit("maintenance", "SubmitMilestone", actor, lane,
               program, item, recipient, amount, hold, memo, **checks)

    def expense(program, item, recipient, amount, hold, memo, actor="clerk", **checks):
        submit("reimbursements", "SubmitExpense", actor, "reimbursements",
               program, item, recipient, amount, hold, memo, **checks)

    def proposal(program, item, recipient, amount, hold, memo, *, lane="emergency", actor="proposer", **checks):
        submit("optimistic", "Propose", actor, lane,
               program, item, recipient, amount, hold, memo, **checks)

    def vote(program, item, reviewer, approve=True, *, lane="maintenance", **checks):
        tx("maintenance", reviewer, "Vote", program, lane, item, evidence(program, lane, item),
           str(approve).lower(), **checks)

    def decide(program, item, officer, approve=True, **checks):
        tx("reimbursements", officer, "Decide", program, "reimbursements", item, evidence(program, "reimbursements", item),
           str(approve).lower(), **checks)

    def advance(count):
        lines.extend(["gnoland wait-for-new-block"] * count)
        lines.append("")

    def assert_period_usage(program, lane, period, amount):
        qeval("treasury", f'GetLanePeriodUsage({program}, "{lane}", {period})', rf"\({amount} int64\)")

    def assert_item(program, lane, item, status, period):
        expression = f'GetReservation({program}, "{lane}", {item})'
        is_true(f'{expression}.Status == "{status}" && {expression}.Period == {period}')

    def check_prune(module, program, count, *args):
        tx(module, "test1", "PruneClosed", program, *args, expected=(f"({count} int64)",),
           patterns=(r"STORAGE DELTA:\s+-[1-9]\d* bytes", r"STORAGE REFUND:\s+[1-9]\d*ugnot",
                     r'"refund_withheld":false'))

    for name in paths:
        check(f"gnokey maketx addpkg {DEPLOY_ARGS} -pkgdir $WORK/{name} -pkgpath {paths[name]} test1", "OK!")

    lines.append("# Open a 1 GNOT program with three policies and a 0.10 GNOT protected floor")
    tx("treasury", "test1", "CreateProgram", "Invalid", "", 0, 20, 2**63-1, 20, 0,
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
       reviewers_csv("reviewer1", "reviewer2", "reviewer3"), 2,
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
    render("treasury", 1, "Village operations", "@sharedbudget", "data:image/svg+xml;base64,", "Protected reserve floor", "100,000 ugnot")
    render("treasury", "1/check/reimbursements/100000", "Spending Check", "PASS", "Period budget", "Compare amounts")

    lines.append("# Ordinary lanes protect the last 100,000 ugnot and emergencies can use it")
    tx("treasury", "observer", "Reserve", 1, "maintenance", "$observer_user_addr", 1, 500, "Unauthorized",
       error="caller is not the pinned policy for this lane")
    milestone(1, 1, "maintpayee", 600_000, 181, "Long hold", error="deadline outside reservation window")
    expense(1, 1, "finance", 300_000, 120, "Self approval", error="finance officer cannot be the recipient")
    expense(1, 1, "expensepayee", 350_001, 120, "Too large", error="item cap exceeded")
    milestone(1, 1, "maintpayee", 600_000, 130, "Replace bridge deck", expected=("(1 int64)", "(300000 int64)"))
    expense(1, 1, "expensepayee", 300_000, 120, "Utility invoice", expected=("(1 int64)", "(0 int64)"))
    spend(1, "reimbursements", 100_000, False, BindingConstraint="reserve_floor", PoolRoom=0, Shortfall=100_000)
    spend(1, "reimbursements", 200_000, False, BindingConstraint="shared_balance", MaxAllowed=0)
    spend(1, "emergency", 100_000, True, MaxAllowed=100_000)
    render("treasury", "1/check/reimbursements/100000", "FAIL", "Reserve floor limits this reservation", "Shared available")
    render("treasury", "1/check/reimbursements/200000", "FAIL", "Shared available balance limits", "200,000 ugnot")
    expense(1, 2, "expensepayee", 100_000, 80, "Floor protected", error="reserve floor exceeded")
    expense(1, 2, "expensepayee", 200_000, 80, "Cash shortfall", error="shared balance exceeded")
    render("reimbursements", "1/reimbursements/2", "Expense not found")
    render("treasury", "1/reimbursements/1", "Utility invoice", "| Status | reserved")
    proposal(1, 1, "emergencypayee", 100_000, 45, "Emergency pump hire", expected=("(1 int64)", "(0 int64)"))
    ledger(1, 1_000_000, 0, 1_000_000, 0, 0)
    render("optimistic", "1/emergency/1", "Challenge ends at block", "$help&func=Veto")
    tx("optimistic", "guardian1", "Veto", 1, "emergency", 1, "Supplier duplicated", expected=("OptimisticVetoed",))
    render("optimistic", "1/emergency/1", "Vetoed by", "Supplier duplicated", "rejected")
    assert_period_usage(1, "emergency", 0, 0)
    proposal(1, 2, "emergencypayee", 100_000, 45, "Restore water supply", expected=("(2 int64)", "(0 int64)"))
    tx("optimistic", "observer", "Settle", 1, "emergency", 2, error="challenge window is still open")
    advance(8)
    render("optimistic", "1/emergency/2", "Anyone can", "$help&func=Settle")
    tx("optimistic", "guardian2", "Veto", 1, "emergency", 2, "Challenge ended", error="challenge window has ended")
    tx("optimistic", "observer", "Settle", 1, "emergency", 2, expected=("OptimisticSettled",))
    is_true("GetProposal(1, \"emergency\", 2).Settled", module="optimistic")

    lines.append("# Quorum and dual control create claims, while deadlock and cancel release the reservation")
    vote(1, 1, "reviewer1", expected=("reserved",))
    vote(1, 1, "reviewer1", error="reviewer already voted")
    vote(1, 1, "reviewer2", expected=("approved",))
    render("maintenance", "1/maintenance/1", "Current address", "| approved |", "Replace bridge deck")
    decide(1, 1, "clerk", error="only the finance officer")
    decide(1, 1, "finance", expected=("approved",))
    ledger(1, 1_000_000, 0, 0, 1_000_000, 0)
    tx("treasury", "observer", "Fund", 1, "", send="300000ugnot", expected=("ProgramFunded",))
    balance(1_300_000, 1_300_000)

    milestone(1, 2, "reviewer3", 120_000, 120, "Reviewer is recipient", expected=("(2 int64)",))
    vote(1, 2, "reviewer3", error="recipient cannot review their own milestone")
    vote(1, 2, "reviewer1", expected=("reserved",))
    vote(1, 2, "reviewer2", approve=False, expected=("rejected", "MilestoneDeadlocked"))
    assert_item(1, "maintenance", 2, "rejected", 0)
    assert_period_usage(1, "maintenance", 0, 600_000)
    ledger(1, 1_300_000, 300_000, 0, 1_000_000, 0)
    milestone(1, 3, "maintpayee", 50_000, 60, "Cancel this order", expected=("(3 int64)",))
    tx("maintenance", "coordinator", "CancelMilestone", 1, "maintenance", 3, expected=("Canceled",))
    assert_item(1, "maintenance", 3, "canceled", 0)
    tx("maintenance", "test1", "RotateReviewer", 1, "maintenance", 0, "$reviewer4_user_addr", expected=("ReviewerRotated",))

    expense(1, 2, "expensepayee", 100_000, 80, "Duplicate invoice", expected=("(2 int64)",))
    tx("reimbursements", "test1", "RotateRoles", 1, "reimbursements", "$newclerk_user_addr", "$newfinance_user_addr",
       expected=("RolesRotated",))
    tx("reimbursements", "clerk", "CancelExpense", 1, "reimbursements", 2, error="only the expense clerk can cancel")
    tx("reimbursements", "newclerk", "CancelExpense", 1, "reimbursements", 2)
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
    render("treasury", "1/maintenance/4", "@bridge", "$help&func=Expire")
    tx("treasury", "observer", "Expire", 1, "maintenance", 4)
    render("treasury", 1, "$help&func=FinalizeClose")
    tx("treasury", "observer", "FinalizeClose", 1)
    ledger(1, 1_300_000, 0, 0, 1_300_000, 0, status="closed")
    render("treasury", 1, "## Earmarks", "$help&func=Redeem")
    tx("treasury", "test1", "Withdraw", 1, "refund", 0, error="use Redeem for refunds")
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
    render("treasury", "2/period/1", "| maintenance | 200,000 ugnot", "/check/maintenance/1")
    advance(8)
    tx("treasury", "observer", "Expire", 2, "maintenance", 1)
    assert_period_usage(2, "maintenance", 0, 0)
    assert_period_usage(2, "maintenance", 1, 200_000)
    vote(2, 2, "reviewer1", approve=False, expected=("reserved",))
    vote(2, 2, "reviewer2", approve=False, expected=("rejected",))
    ledger(2, 400_000, 400_000, 0, 0, 0)
    tx("treasury", "sponsorb", "CloseIssuance", 2)
    advance(16)
    tx("treasury", "observer", "FinalizeClose", 2)
    view = "GetProgram(2)"
    is_true(f"{view}.CurrentPeriod == {view}.ClosedPeriod && {view}.ClosedPeriod > 0 && "
            f"{view}.ClosedPeriod == ({view}.IssueClosedHeight - {view}.StartHeight) / {view}.PeriodBlocks && "
            f"{view}.ClosedHeight - {view}.IssueClosedHeight >= {view}.PeriodBlocks")

    lines.append("# Withdraw after closure, verify isolation, and recover locked storage deposit")
    tx("treasury", "observer", "Withdraw", 1, "maintenance", 1, error="claim is payable only to its recipient")
    tx("treasury", "maintpayee", "Withdraw", 1, "maintenance", 1)
    tx("treasury", "expensepayee", "Withdraw", 1, "reimbursements", 1)
    tx("treasury", "emergencypayee", "Withdraw", 1, "emergency", 2)
    tx("treasury", "test1", "Redeem", 1, "", error="no contribution to redeem")
    tx("treasury", "observer", "Redeem", 1, "", expected=("(300000 int64)", "Redeemed"))
    tx("treasury", "observer", "Redeem", 1, "", error="no contribution to redeem")
    balance(400_000, 400_000)
    ledger(1, 1_300_000, 0, 0, 0, 1_300_000, status="closed")
    ledger(2, 400_000, 0, 0, 400_000, 0, status="closed")
    render("treasury", 1, "$help&func=PruneClosed")
    check_prune("treasury", 1, 9)
    is_true('GetProgram(1).Pruned && len(GetProgram(1).Policies) == 3 && len(ListReservations(1, "maintenance", 0, 20)) == 0')
    for module, lane, view_fn, count in (
        ("maintenance", "maintenance", "GetMilestone", 4),
        ("reimbursements", "reimbursements", "GetExpense", 3),
        ("optimistic", "emergency", "GetProposal", 2),
    ):
        is_true(f'{view_fn}(1, "{lane}", 1).Pruned', module=module)
        tx(module, "observer", "PruneClosed", 1, lane, error="only the program sponsor can prune")
        check_prune(module, 1, count, lane)
        is_true(f'{view_fn}(1, "{lane}", 1).Pruned', module=module)
        tx(module, "test1", "PruneClosed", 1, lane, error="pruning requires an unpruned closed lane")
    assert_period_usage(1, "maintenance", 0, 0)
    render("treasury", "1/maintenance/1", "Reservation records were pruned")
    render("treasury", "1/earmark/general", "General fund", "300,000 ugnot")
    ledger(1, 1_300_000, 0, 0, 0, 1_300_000, status="closed")
    tx("treasury", "sponsorb", "Redeem", 2, "", expected=("(400000 int64)",))
    balance(0, 0)

    lines.append("# A third-party lane settles a micro-grant and issuance closes on schedule")
    create("test1", "Micro-grants", 5_000, 8, 10, 20)
    add_policy("test1", 3, "micro-grants", "custom_policy", 100_000, 80_000)
    tx("custom_policy", "test1", "Configure", 3, "micro-grants", "$coordinator_user_addr")
    tx("treasury", "test1", "Open", 3, send="50000ugnot")
    tx("custom_policy", "coordinator", "ApproveGrant", 3, "micro-grants", "$maintpayee_user_addr", 25_000, "Garden supplies",
       expected=("(1 int64)",))
    assert_item(3, "micro-grants", 1, "approved", 0)
    advance(20)
    ledger(3, 50_000, 25_000, 0, 25_000, 0, status="issuance_closed")
    tx("treasury", "test1", "Fund", 3, "", send="1ugnot", error="program is not accepting funds")
    tx("treasury", "observer", "FinalizeClose", 3)
    is_true("GetProgram(3).ClosedPeriod == 1 && GetProgram(3).IssueClosedHeight == GetProgram(3).IssueEndHeight")
    tx("treasury", "maintpayee", "Withdraw", 3, "micro-grants", 1)
    tx("treasury", "test1", "Redeem", 3, "", expected=("(25000 int64)",))
    balance(0, 0)

    lines.append("# Failed storage payment rolls back funding and direct transfers stay unallocated")
    create("test1", "Storage rollback", 0, 100, 200, 150)
    add_policy("test1", 4, "reimbursements", "reimbursements", 500_000, 350_000)
    tx("reimbursements", "test1", "Configure", 4, "reimbursements", "$clerk_user_addr", "$finance_user_addr")
    tx("treasury", "test1", "Open", 4, send="100ugnot")
    expense(4, 1, "expensepayee", 1, 100, "Storage payment")
    decide(4, 1, "finance", expected=("approved",))
    tx("treasury", "expensepayee", "Withdraw", 4, "reimbursements", 1)
    tx("treasury", "feepayee", "Fund", 4, "", send="1ugnot", error="storage deposit processing")
    ledger(4, 100, 99, 0, 0, 1)
    balance(99, 99)
    check(f"gnokey maketx send {ROOT_ARGS} -to $feepayee_user_addr -send 1200000ugnot test1", "OK!")
    tx("treasury", "feepayee", "Fund", 4, "", send="1ugnot")
    check(f"gnokey maketx send {ROOT_ARGS} -to {treasury_address} -send 123ugnot test1", "OK!")
    balance(223, 100)
    ledger(4, 101, 100, 0, 0, 1)
    spend(4, "reimbursements", 101, False, BindingConstraint="shared_balance", PoolRoom=100)
    tx("treasury", "test1", "CloseIssuance", 4)
    tx("treasury", "observer", "FinalizeClose", 4)
    tx("treasury", "test1", "Redeem", 4, "", expected=("(99 int64)",))
    tx("treasury", "feepayee", "Redeem", 4, "", expected=("(1 int64)",))
    balance(123, 0)

    lines.append("# A DAO opens with a realm banker, administers maintenance, and receives claims")
    dao_args = (
        "DAO river works", paths["maintenance"], "$coordinator_user_addr",
        reviewers_csv("reviewer1", "reviewer2", "reviewer3"), 2, 50_000,
    )
    tx("dao_sponsor", "observer", "CreateAndOpen", *dao_args, error="only the executor")
    tx("dao_sponsor", "test1", "CreateAndOpen", *dao_args, error="insufficient coins error")
    is_true("LatestProgramID() == 4")
    check(f"gnokey maketx send {ROOT_ARGS} -to {dao_address} -send 90000ugnot test1", "OK!")
    tx("dao_sponsor", "test1", "CreateAndOpen", *dao_args, expected=("(5 int64)", "ProgramOpened"))
    is_true(f'GetProgram(5).Sponsor == address("{dao_address}")')
    tx("dao_sponsor", "test1", "Contribute", 5, 10_000, send="10000ugnot")
    balance(60_123, 60_000)
    tx("dao_sponsor", "test1", "RotateCoordinator", 5, "$newclerk_user_addr", expected=("CoordinatorRotated",))
    milestone(5, 1, "maintpayee", 12_000, 30, "Former coordinator", error="only the maintenance coordinator")
    tx("maintenance", "newclerk", "SubmitMilestone", 5, "maintenance", dao_address,
       12_000, 30, proof_digest(5, "maintenance", 1), "Reimburse the DAO")
    vote(5, 1, "reviewer1")
    vote(5, 1, "reviewer2", expected=("approved",))
    tx("dao_sponsor", "test1", "Withdraw", 5, "maintenance", 1, expected=("Withdrawn",))
    tx("dao_sponsor", "test1", "CloseIssuance", 5)
    tx("treasury", "observer", "FinalizeClose", 5)
    tx("dao_sponsor", "test1", "Redeem", 5, "", expected=("(48000 int64)",))
    ledger(5, 60_000, 0, 0, 0, 60_000, status="closed")
    balance(123, 0)

    lines.append("# GRC20 opening, donation and withdrawal use allowances and independent custody")
    token_id = f'{paths["test_token"]}.CRED.0000000'
    token_key = "t" + hashlib.sha256(token_id.encode("utf-8")).hexdigest()[:24]
    token_asset = f"grc20:{token_key}"
    tx("test_token", "test1", "Register", "credits", error="expected a GRC20 token")
    tx("test_token", "test1", "Initialize", "$test1_user_addr", "$observer_user_addr")
    tx("test_token", "test1", "Register", "Bad Key", error="invalid GRC20 token key")
    tx("test_token", "test1", "Register", "credits", error="token key must equal TokenKey(token)")
    tx("test_token", "test1", "RegisterCanonical", expected=("TokenRegistered", token_key))
    tx("test_token", "test1", "Register", token_key, error="token key already registered")
    tx("test_token", "test1", "Register", "alias", error="token key must equal TokenKey(token)")
    is_true(f'GetTokenMetadata("{token_key}").Symbol == "CRED" && GetTokenMetadata("{token_key}").Decimals == 2')
    tx("treasury", "test1", "CreateProgram", "Unregistered", "grc20:unknown", 0, 20, 30, 10, 0,
       error="GRC20 token is not registered")
    create("test1", "Credit grants", 1_000, 20, 120, 20, asset=token_asset)
    add_policy("test1", 6, "grants", "custom_policy", 40_000, 30_000)
    tx("custom_policy", "test1", "Configure", 6, "grants", "$coordinator_user_addr")
    tx("treasury", "test1", "Open", 6, send="1ugnot", error="use OpenToken or FundToken")
    tx("treasury", "observer", "OpenToken", 6, 40_000, error="only the program sponsor")
    tx("treasury", "test1", "OpenToken", 6, 40_000, error="GRC20 funding failed")
    tx("test_token", "test1", "Allow", treasury_address, 40_000)
    tx("treasury", "test1", "OpenToken", 6, 40_000)
    tx("test_token", "observer", "Allow", treasury_address, 7_000)
    tx("treasury", "observer", "FundToken", 6, "", 7_000, expected=("ProgramFunded",))
    asset_balance(token_asset, 47_000, 47_000)
    balance(123, 0)
    render("treasury", 6, token_asset, "470 CRED", "$help&func=FundToken")
    tx("custom_policy", "coordinator", "ApproveGrant", 6, "grants", dao_address, 12_345, "DAO grant")
    tx("dao_sponsor", "test1", "Withdraw", 6, "grants", 1)
    qeval("test_token", f'BalanceOf(address("{dao_address}"))', r"\(12345 int64\)")
    asset_balance(token_asset, 34_655, 34_655)
    tx("treasury", "test1", "CloseIssuance", 6)
    tx("treasury", "observer", "FinalizeClose", 6)
    tx("treasury", "test1", "Redeem", 6, "")
    tx("treasury", "observer", "Redeem", 6, "")
    asset_balance(token_asset, 0, 0)

    lines.append("# Two maintenance lanes and two optimistic lanes share a pool and isolate IDs and roles")
    create("test1", "Multi-lane workshop", 25_000, 200, 300, 80, gov_delay=18)
    for lane in ("maintenance", "repairs"):
        add_policy("test1", 7, lane, "maintenance", 30_000, 15_000)
    for lane in ("emergency", "contingency"):
        add_policy("test1", 7, lane, "optimistic", 20_000, 10_000, priority=True)
    configure_maintenance("test1", 7, quorum=3, reviewers=("reviewer1", "reviewer2", "reviewer3", "reviewer4"))
    configure_maintenance("test1", 7, "repairs", coordinator="newclerk", reviewers=("reviewer1", "reviewer2"))
    for lane in ("emergency", "contingency"):
        tx("optimistic", "test1", "Configure", 7, lane, "$proposer_user_addr", "$guardian1_user_addr",
           "$guardian2_user_addr", 1, error="challenge window requires at least 2 blocks")
        tx("optimistic", "test1", "Configure", 7, lane, "$proposer_user_addr", "$guardian1_user_addr",
           "$guardian2_user_addr", 4)
    tx("treasury", "test1", "Open", 7, send="80000ugnot")
    tx("dao_sponsor", "test1", "Contribute", 7, 5_000, expected=("ProgramFunded",))
    is_true("GetProgram(7).Balance.Available == 85000")
    render("maintenance", 7, "Maintenance lanes", ":7/maintenance", ":7/repairs")
    render("maintenance", "7/repairs", "2 of 2 reviewers", "$help&func=SubmitMilestone")
    render("optimistic", 7, "Optimistic policy lanes", ":7/emergency", ":7/contingency")
    render("treasury", 7, "/check/maintenance/15000", "/check/maintenance/15001")

    milestone(7, 1, "maintpayee", 1_000, 50, "Primary lane approval")
    milestone(7, 1, "expensepayee", 1_000, 50, "Second lane ID", lane="repairs", actor="newclerk",
              expected=("(1 int64)",))
    for reviewer in ("reviewer1", "reviewer2"):
        vote(7, 1, reviewer, expected=("reserved",))
    vote(7, 1, "reviewer3", expected=("approved",))
    is_true('GetMilestone(7, "maintenance", 1).Reservation.Status == "approved" && '
            'GetMilestone(7, "repairs", 1).Reservation.Status == "reserved"', module="maintenance")
    tx("maintenance", "newclerk", "CancelMilestone", 7, "repairs", 1)

    milestone(7, 2, "maintpayee", 1_250, 50, "Rotation to the recipient")
    vote(7, 2, "reviewer1", expected=("reserved",))
    vote(7, 2, "reviewer2", approve=False, expected=("reserved",))
    tx("maintenance", "observer", "ResolveDeadlock", 7, "maintenance", 2, error="milestone can still reach quorum")
    tx("maintenance", "test1", "RotateReviewer", 7, "maintenance", 2, "$maintpayee_user_addr")
    render("maintenance", "7/maintenance/2", "$help&func=ResolveDeadlock")
    tx("maintenance", "observer", "ResolveDeadlock", 7, "maintenance", 2, expected=("MilestoneDeadlocked",))
    assert_item(7, "maintenance", 2, "rejected", 0)

    milestone(7, 3, "expensepayee", 1_500, 50, "Rotation to a past voter")
    vote(7, 3, "reviewer1", expected=("reserved",))
    vote(7, 3, "reviewer2", approve=False, expected=("reserved",))
    tx("maintenance", "test1", "RotateReviewer", 7, "maintenance", 0, "$reviewer3_user_addr")
    tx("maintenance", "test1", "RotateReviewer", 7, "maintenance", 3, "$reviewer1_user_addr")
    vote(7, 3, "reviewer1", expected=("rejected", "MilestoneDeadlocked"))
    assert_period_usage(7, "maintenance", 0, 1_000)

    proposal(7, 1, "proposer", 900, 10, "Self funding", error="proposer cannot be the recipient")
    proposal(7, 1, "emergencypayee", 900, 5, "Too little time",
             error="hold must leave at least 2 blocks after the challenge window")
    tx("optimistic", "test1", "RotateProposer", 7, "contingency", "$guardian1_user_addr", error="proposer cannot be a guardian")
    tx("optimistic", "test1", "RotateProposer", 7, "contingency", "$observer_user_addr", expected=("ProposerRotated",))
    proposal(7, 1, "emergencypayee", 900, 12, "Former proposer", lane="contingency", error="only the optimistic proposer")
    proposal(7, 1, "emergencypayee", 900, 60, "Separate pending item", lane="contingency", actor="observer",
             expected=("(1 int64)",))
    proposal(7, 1, "emergencypayee", 1_000, 6, "Minimum safe hold", expected=("(1 int64)",))
    minimum = 'GetProposal(7, "emergency", 1)'
    is_true(f"{minimum}.Reservation.Deadline == {minimum}.ChallengeEnd + 2", module="optimistic")
    proposal(7, 2, "emergencypayee", 1_000, 30, "Settle after challenge", expected=("(2 int64)",))
    advance(6)
    tx("treasury", "observer", "Expire", 7, "emergency", 1)
    tx("optimistic", "observer", "Settle", 7, "emergency", 2, expected=("OptimisticSettled",))
    tx("optimistic", "observer", "CancelProposal", 7, "contingency", 1)
    is_true('GetProposal(7, "emergency", 2).Settled && GetProposal(7, "contingency", 1).Reservation.Status == "canceled"',
            module="optimistic")

    lines.append("# Governance delay gates permissionless execution and sponsor transfer requires acceptance")
    tx("treasury", "test1", "UpdateReserveFloor", 7, 15_000, error="governance delay requires QueueReserveFloor")
    tx("treasury", "test1", "QueueReserveFloor", 7, 15_000, expected=("ReserveFloorQueued",))
    tx("treasury", "test1", "QueuePolicyCaps", 7, "maintenance", 60_000, 50_000, expected=("PolicyCapsQueued",))
    is_true("GetProgram(7).ReserveFloor == 25000 && GetProgram(7).PendingFloor == 15000 && "
            "GetProgram(7).PendingFloorETA > GetProgram(7).CurrentHeight && GetProgram(7).Policies[0].ItemCap == 15000")
    tx("treasury", "observer", "ExecuteReserveFloor", 7, error="governance change is timelocked")
    tx("treasury", "observer", "ExecutePolicyCaps", 7, "maintenance", error="governance change is timelocked")
    tx("treasury", "observer", "Fund", 7, "maintenance", send="1000ugnot",
       error="this team has a queued limit change")
    tx("treasury", "observer", "CancelPendingReserveFloor", 7, error="only the program sponsor")
    tx("treasury", "test1", "CancelPendingReserveFloor", 7, expected=("ReserveFloorCanceled",))
    tx("treasury", "test1", "QueueReserveFloor", 7, 15_000)
    advance(18)
    tx("treasury", "observer", "ExecuteReserveFloor", 7, expected=("ReserveFloorUpdated",))
    spend(7, "maintenance", 1_000, False, BindingConstraint="exit_window")
    tx("treasury", "observer", "ExecutePolicyCaps", 7, "maintenance", expected=("PolicyCapsUpdated",))
    spend(7, "maintenance", 50_000, True, Available=83_000, MaxAllowed=50_000)
    tx("treasury", "test1", "QueueReserveFloor", 7, 16_000)
    tx("treasury", "test1", "ProposeSponsorTransfer", 7, "$sponsorb_user_addr")
    is_true("GetProgram(7).PendingSponsor != address(\"\") && GetProgram(7).PendingSponsor != GetProgram(7).Sponsor")
    tx("treasury", "observer", "AcceptSponsorTransfer", 7, error="only the pending sponsor")
    tx("treasury", "sponsorb", "AcceptSponsorTransfer", 7, expected=("SponsorTransferred",))
    is_true("GetProgram(7).PendingFloorETA == 0")
    tx("maintenance", "test1", "RotateCoordinator", 7, "maintenance", "$newclerk_user_addr", error="only the program sponsor")
    tx("maintenance", "sponsorb", "RotateCoordinator", 7, "maintenance", "$newclerk_user_addr", expected=("CoordinatorRotated",))

    lines.append("# A native-denom program withdraws its own denom and a canceled draft releases its lane trees")
    create("sponsorb", "Other coin grants", 0, 20, 100, 20, asset="uother")
    add_policy("sponsorb", 8, "grants", "custom_policy", 500, 400)
    tx("custom_policy", "sponsorb", "Configure", 8, "grants", "$coordinator_user_addr")
    tx("treasury", "sponsorb", "Open", 8, send="10ugnot", error="attach a positive amount of uother")
    tx("treasury", "sponsorb", "Open", 8, send="600uother")
    asset_balance("uother", 600, 600)
    tx("custom_policy", "coordinator", "ApproveGrant", 8, "grants", "$maintpayee_user_addr", 125, "Native grant")
    tx("treasury", "maintpayee", "Withdraw", 8, "grants", 1)
    asset_balance("uother", 475, 475)
    render("treasury", "8/grants/1", "125 uother")
    tx("treasury", "sponsorb", "CloseIssuance", 8)
    tx("treasury", "observer", "FinalizeClose", 8)
    tx("treasury", "sponsorb", "Redeem", 8, "", expected=("(475 int64)",))
    asset_balance("uother", 0, 0)
    balance(85_123, 85_000)

    create("test1", "Canceled workshop", 0, 20, 120, 20)
    add_policy("test1", 9, "grants", "custom_policy", 500, 400)
    tx("custom_policy", "test1", "Configure", 9, "grants", "$coordinator_user_addr")
    tx("treasury", "observer", "RemovePolicy", 9, "grants", error="only the program sponsor")
    tx("treasury", "test1", "RemovePolicy", 9, "grants", expected=("PolicyRemoved",))
    add_policy("test1", 9, "grants", "custom_policy", 100, 60)
    tx("custom_policy", "test1", "Configure", 9, "grants", "$newclerk_user_addr")
    tx("treasury", "test1", "CancelDraft", 9, expected=("DraftCanceled",))
    is_true('GetProgram(9).Status == "canceled" && len(GetProgram(9).Policies) == 0')
    tx("treasury", "test1", "Open", 9, send="10ugnot", error="opening requires a draft")

    lines.append("# Earmarked funds stay isolated to their lane and return pro rata on close")
    create("test1", "Earmarked operations", 0, 100, 200, 60)
    add_policy("test1", 10, "maintenance", "maintenance", 500_000, 500_000)
    add_policy("test1", 10, "reimbursements", "reimbursements", 500_000, 500_000)
    configure_maintenance("test1", 10)
    tx("reimbursements", "test1", "Configure", 10, "reimbursements", "$clerk_user_addr", "$finance_user_addr")
    tx("treasury", "test1", "Open", 10, send="100000ugnot")
    tx("treasury", "observer", "Fund", 10, "reimbursements", send="200000ugnot", expected=("ProgramFunded",))
    spend(10, "maintenance", 150_000, False, BindingConstraint="earmarked_elsewhere", ElsewhereEarmarked=200_000)
    render("treasury", "10/check/maintenance/150000", "FAIL", "Money exists, but it is earmarked for other lanes")
    milestone(10, 1, "maintpayee", 150_000, 40, "Blocked by earmark", error="funds are earmarked for another lane")
    expense(10, 1, "expensepayee", 80_000, 40, "Earmarked supplies", expected=("(1 int64)", "(220000 int64)"))
    tx("reimbursements", "finance", "DecidePartial", 10, "reimbursements", 1,
       evidence(10, "reimbursements", 1), 50_000, "Verified receipt", expected=("approved",))
    tx("treasury", "expensepayee", "Withdraw", 10, "reimbursements", 1)
    tx("treasury", "test1", "CloseIssuance", 10)
    tx("treasury", "observer", "FinalizeClose", 10)
    tx("treasury", "observer", "Redeem", 10, "reimbursements", expected=("(150000 int64)", "Redeemed"))
    tx("treasury", "test1", "Redeem", 10, "", expected=("(100000 int64)", "Redeemed"))
    ledger(10, 300_000, 0, 0, 0, 300_000, status="closed")
    balance(85_123, 85_000)

    lines.append("# The default directory visits 20 programs and the second page returns older rows")
    for idx in range(11, 23):
        create("test1", f"Directory draft {idx}", 0, 20, 100, 20)
    is_true("len(ListPrograms(0, 20)) == 20 && len(ListPrograms(20, 20)) == 2")
    render("treasury", "", "Page 1 of 2", "Directory draft 22", "Micro-grants", ":page/2",
           absent=("Village operations", "Road upkeep"))
    render("treasury", "page/2", "Page 2 of 2", "Village operations", "Road upkeep", ":page/1",
           absent=("Directory draft 22", "Micro-grants"))
    render("treasury", "page/3", "Directory page not found")

    lines.append("# v6: donor pages render on a real node, where revive() is unavailable")
    render("treasury", f"5/donor/{dao_address}", "Donor Receipt", "General")
    render("treasury", "5/donor/g1bad", "Invalid Gno address.")
    render("treasury", f"5/donor/{dao_address.upper()}", "Invalid Gno address.")

    lines.append("# v6: a plain bank send to a deposit address becomes an earmarked contribution")
    refund_to = dao_address
    create("test1", "Deposit fund", 0, 100, 400, 60)
    add_policy("test1", 23, "maintenance", "maintenance", 500_000, 500_000)
    configure_maintenance("test1", 23)
    deposit_address = realm_address(f'{paths["deposit"]}#23/maintenance.lane/{refund_to}')
    general_deposit = realm_address(f'{paths["deposit"]}#23/general/{refund_to}')
    qeval("deposit", f'DepositAddress(23, "maintenance", address("{refund_to}"))', re.escape(deposit_address))
    qeval("deposit", f'DepositAddress(23, "", address("{refund_to}"))', re.escape(general_deposit))
    tx("deposit", "observer", "Sweep", 23, "maintenance", refund_to, error="nothing to sweep")
    check(f"gnokey maketx send {ROOT_ARGS} -send 40000ugnot -to {deposit_address} observer", "OK!")
    tx("deposit", "observer", "Sweep", 23, "maintenance", refund_to,
       error="the fund is still a draft; sweep after it opens")
    tx("treasury", "test1", "Open", 23, send="100000ugnot")
    tx("deposit", "observer", "Sweep", 23, "maintenance", refund_to, send="1ugnot",
       error="send coins to the deposit address with a bank transfer, not attached to this call")
    tx("deposit", "observer", "Sweep", 23, "maintenance", refund_to, expected=("(40000 int64)", "DepositSwept"))
    is_true('GetBucket(23, "maintenance").Contributed == 40000')
    is_true(f'GetDeposit(23, "maintenance", address("{refund_to}")).Contributed == 40000', module="deposit")
    render("deposit", "", "Deposit addresses", "Deposit fund")
    render("deposit", f"23/maintenance/{refund_to}", deposit_address, "In the fund", "40,000 ugnot")
    render("deposit", "23/maintenance/g1bad", "Invalid refund address")
    render("treasury", f"23/donor/{deposit_address}", "Donor Receipt", "maintenance")
    tx("deposit", "observer", "Return", 23, "maintenance", refund_to, error="bucket is not redeemable")
    tx("treasury", "test1", "CloseIssuance", 23)
    tx("treasury", "observer", "FinalizeClose", 23)
    tx("deposit", "observer", "Return", 23, "maintenance", refund_to, expected=("(40000 int64)", "DepositReturned"))
    is_true(f'GetDeposit(23, "maintenance", address("{refund_to}")).Redeemed == 40000', module="deposit")
    check(f"gnokey maketx send {ROOT_ARGS} -send 7000ugnot -to {deposit_address} observer", "OK!")
    tx("deposit", "observer", "Sweep", 23, "maintenance", refund_to, expected=("(0 int64)", "DepositRefunded"))

    lines.append("# v6: anyone applies for an open grant and a review committee decides")
    create("test1", "Open micro-grants", 0, 100, 400, 60)
    add_policy("test1", 24, "grants", "open_grants", 100_000, 40_000)
    tx("open_grants", "test1", "Configure", 24, "grants", reviewers_csv("reviewer1", "reviewer2", "reviewer3"), 2, 3, 50,
       expected=("OpenGrantsConfigured", "PolicyRegistered"))
    tx("treasury", "test1", "Open", 24, send="200000ugnot")
    tx("open_grants", "observer", "Apply", 24, "grants", 30_000, 51, proof_digest(24, "grants", 1), "Too long",
       error="hold exceeds this lane")
    tx("open_grants", "observer", "Apply", 24, "grants", 30_000, 40, proof_digest(24, "grants", 1), "Docs translation",
       expected=("(1 int64)", "GrantApplied"))
    tx("open_grants", "observer", "Apply", 24, "grants", 1_000, 40, proof_digest(24, "grants", 2), "Second",
       error="you already have an open application in this lane")
    tx("open_grants", "reviewer1", "ApprovePartial", 24, "grants", 1, evidence(24, "grants", 1), 25_000,
       "Docs only this round", expected=("reserved",))
    tx("open_grants", "reviewer2", "Approve", 24, "grants", 1, evidence(24, "grants", 1), expected=("approved", "GrantDecided"))
    tx("treasury", "observer", "Withdraw", 24, "grants", 1, expected=("Withdrawn",))
    render("open_grants", "24/grants/1", "Grant application 1", "approved", "25,000 ugnot", "Docs only this round")
    render("open_grants", "24/grants", "Recent applications", "Reviewer 3")
    tx("open_grants", "reviewer3", "Apply", 24, "grants", 10_000, 40, proof_digest(24, "grants", 2), "Reviewer tooling",
       expected=("(2 int64)",))
    tx("open_grants", "reviewer3", "Approve", 24, "grants", 2, evidence(24, "grants", 2),
       error="reviewers cannot review their own application")
    tx("open_grants", "reviewer1", "Reject", 24, "grants", 2, evidence(24, "grants", 2), "Out of scope", expected=("reserved",))
    tx("open_grants", "reviewer2", "Reject", 24, "grants", 2, evidence(24, "grants", 2), "", expected=("rejected",))

    lines.append("# v6: tokens listed in grc20reg bind under their canonical key")
    tx("treasury", "observer", "RegisterFromRegistry", "gno.land/r/demo/missing/v1.NOPE", error="token is not listed in grc20reg")
    tx("treasury", "observer", "RegisterFromRegistry", "gno.land/r/gnoland/wugnot.wugnot",
       expected=("TokenRegistered", "gno.land/r/gnoland/wugnot.wugnot"))

    lines.append("# v6: recurring stipends plug into treasury/v6 without changing it")
    create("test1", "Contributor Stipends", 20_000, 100, 400, 60)
    add_policy("test1", 25, "stipends", "stipends", 100_000, 50_000)
    tx("stipends", "test1", "Configure", 25, "stipends", reviewers_csv("reviewer1", "reviewer2", "reviewer3"), 2,
       expected=("StipendsConfigured", "PolicyRegistered"))
    tx("treasury", "test1", "Open", 25, send="150000ugnot")
    tx("stipends", "reviewer1", "ProposeSchedule", 25, "stipends", "$maintpayee_user_addr", 20_000, 2, 3, "Monthly contributor stipend",
       expected=("(1 int64)", "ScheduleProposed"))
    tx("stipends", "reviewer1", "ApproveSchedule", 25, "stipends", 1, expected=("pending",))
    tx("stipends", "reviewer2", "ApproveSchedule", 25, "stipends", 1, expected=("active", "ScheduleApproved"))
    tx("stipends", "observer", "PayDue", 25, "stipends", 1, error="payment is not due yet")
    advance(2)
    tx("stipends", "observer", "PayDue", 25, "stipends", 1, expected=("(1 int64)", "SchedulePaid"))
    tx("treasury", "maintpayee", "Withdraw", 25, "stipends", 1, expected=("Withdrawn",))
    render("stipends", "25/stipends/1", "# Schedule 1", "1 of 3", "withdrawn")

    for name, directory in dirs.items():
        files = [directory / "gnomod.toml"]
        files += sorted(path for path in directory.glob("*.gno") if not path.name.endswith("_test.gno"))
        for path in files:
            content = path.read_text(encoding="utf-8").replace(old_namespace, new_namespace)
            lines += [f"-- {name}/{path.name} --", content.rstrip()]
    lines.extend(test_token_files(paths))
    return "\n".join(lines) + "\n"


def test_token_files(paths):
    return [
        "-- test_token/gnomod.toml --",
        f'module = "{paths["test_token"]}"\ngno = "0.9"',
        "-- test_token/test_token.gno --",
        f'''package test_token

import (
    "gno.land/p/nt/grc20/v0"
    "{paths["treasury"]}"
)

var token *grc20.Token
var ledger *grc20.PrivateLedger

func Initialize(cur realm, sponsor, donor address) {{
    if token != nil {{
        panic("test token already initialized")
    }}
    token, ledger = grc20.NewToken("Workshop credit", "CRED", 2, 0, cur)
    if err := ledger.Mint(sponsor, 100000); err != nil {{
        panic(err)
    }}
    if err := ledger.Mint(donor, 10000); err != nil {{
        panic(err)
    }}
}}

func Register(cur realm, key string) {{
    treasury.RegisterToken(cross(cur), key, token)
}}

func RegisterCanonical(cur realm) string {{
    key := treasury.TokenKey(token)
    treasury.RegisterToken(cross(cur), key, token)
    return key
}}

func Allow(cur realm, spender address, amount int64) {{
    if err := ledger.CallerTeller().Approve(0, cur, spender, amount); err != nil {{
        panic(err)
    }}
}}

func BalanceOf(owner address) int64 {{
    return token.BalanceOf(owner)
}}''',
    ]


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
