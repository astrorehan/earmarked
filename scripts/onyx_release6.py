#!/usr/bin/env python3
"""Deployment and on-chain showcase tool for Earmarked release 6 on Onyx (onyx-1).

Release 6 reuses the release 5 tool (scripts/onyx_release5.py) for gnokey, gas simulation,
evidence and resume. This file points it at the v6 packages and adds what v6 brings:

  accounts       create and top up the showcase keys (release 5 roles plus two grant applicants)
  deploy         budget/v4 stays as it is; deploy treasury, maintenance, reimbursements,
                 optimistic, escalation, deposit and open_grants v6, then the two examples,
                 waiting for each package to be live in GPAS
  showcase       Fund #1, settled: the release 5 story plus a plain bank send to a deposit
                 address, swept into an earmark and returned to its refund address at close.
                 Fund #2, live with 150,000-block holds.
  live-showcase  Fund #3, the live judge fund with 900,000-block holds. The AI agent also
                 proposes once through a gnokey session key scoped to optimistic/v6.
  grants         Fund #4, the Gnome Tavern Open Micro-Grants Pool: open_grants/v6 teams and
                 a community earmark that arrives through a deposit address.
  verify         read-only checks of the v6 pages and refusals, recorded in the evidence file
  status         balances, package status and an evidence summary

Python 3 standard library only. Secrets stay in ~/.config/gno/earmarked (mode 600) and are
passed to gnokey on stdin, never on the command line, and redacted from output.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shlex
import stat
import sys
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True  # keep scripts/__pycache__ out of the repository
sys.path.insert(0, str(Path(__file__).resolve().parent))
import onyx_release5 as r5  # noqa: E402

REPO_ROOT = r5.REPO_ROOT
EVIDENCE_PATH = REPO_ROOT / "docs" / "evidence" / "release-6.json"

PACKAGE_ORDER: tuple[r5.PackageSpec, ...] = (
    r5.PackageSpec("budget", "contracts/budget"),
    r5.PackageSpec("treasury", "contracts/treasury"),
    r5.PackageSpec("maintenance", "contracts/maintenance"),
    r5.PackageSpec("reimbursements", "contracts/reimbursements"),
    r5.PackageSpec("optimistic", "contracts/optimistic"),
    r5.PackageSpec("escalation", "contracts/escalation"),
    r5.PackageSpec("deposit", "contracts/deposit"),
    r5.PackageSpec("open_grants", "contracts/open_grants"),
    r5.PackageSpec("custom_policy", "examples/custom_policy", is_example=True),
    r5.PackageSpec("dao_sponsor", "examples/dao_sponsor", is_example=True),
)
CORE_PACKAGES = tuple(spec.name for spec in PACKAGE_ORDER if not spec.is_example)

SHOWCASE_ACCOUNTS: tuple[r5.AccountSpec, ...] = r5.SHOWCASE_ACCOUNTS + (
    # Anyone may apply for an open grant; these two keys play outside applicants.
    r5.AccountSpec("applicant1", "earmarked-applicant1", 5.0),
    r5.AccountSpec("applicant2", "earmarked-applicant2", 5.0),
)

# The agent's session key: a second key that may only call optimistic/v6 for the agent.
# It is not a showcase account and holds no funds; the master account pays.
SESSION_KEY = "earmarked-agent-session"
SESSION_EXPIRY = "30d"
SESSION_SPEND_LIMIT = "2000000ugnot"

FUND1_TITLE = "Release 6 Settled Earmark Showcase"
FUND2_TITLE = "Short-Hold Earmark Showcase"  # Fund #2's holds lapse after about a week; Fund #3 is the judge fund
DEPOSIT_LANE_FUND1 = "emergency"  # unused by Fund #1's story, so its other numbers stay as in release 5
DEPOSIT_AMOUNT_FUND1 = 50_000

GRANTS_TITLE = "Gnome Tavern Open Micro-Grants Pool"
GRANT_LANES = ("docs", "tooling")
GRANT_PERIOD_CAP = "400000"
GRANT_ITEM_CAP = "100000"
GRANT_MAX_OPEN = "10"

# The release 5 functions look these names up in their own module at call time.
r5.PACKAGE_ORDER = PACKAGE_ORDER
r5.SHOWCASE_ACCOUNTS = SHOWCASE_ACCOUNTS
r5.DEFAULT_EVIDENCE_PATH = EVIDENCE_PATH

OnyxError = r5.OnyxError


def package_address(path: str) -> str:
    """The g1 address gno.land derives for a package path (sha256("pkgPath:" + path)[:20], bech32)."""
    digest = hashlib.sha256(f"pkgPath:{path}".encode()).digest()[:20]
    value = int.from_bytes(digest, "big")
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


def deposit_subpath(program_id: int, earmark: str, refund_to: str) -> str:
    slug = f"{earmark}.lane" if earmark else "general"
    return f"{program_id}/{slug}/{refund_to}"


def derive_deposit_address(deposit_realm: str, program_id: int, earmark: str, refund_to: str) -> str:
    """chain.DerivePkgSubAddr(deposit realm, Subpath(...)), computed off-chain."""
    return package_address(f"{deposit_realm}#{deposit_subpath(program_id, earmark, refund_to)}")


def decode_deposit_view(raw: list[Any]) -> dict[str, Any]:
    keys = ("Address", "Subpath", "Asset", "Waiting", "State", "Reason", "Contributed", "Redeemed", "Redeemable")
    return dict(zip(keys, raw))


def decode_application_view(raw: list[Any]) -> dict[str, Any]:
    keys = ("Pruned", "Evidence", "Applicant", "Votes", "Voters", "Amounts", "Reasons", "Reservation")
    view = dict(zip(keys, raw))
    reservation_keys = (
        "ID", "Lane", "Recipient", "Amount", "Status", "Period", "Deadline", "Memo",
        "ExpiredAtHeight", "Paid", "Requested", "FromEarmark", "FromGeneral", "Note",
    )
    view["Reservation"] = dict(zip(reservation_keys, view.get("Reservation") or []))
    return view


def gnokey_keys_with_pubkeys(client: r5.OnyxClient) -> dict[str, tuple[str, str]]:
    rc, out, err = client.run_gnokey(["list", "-home", str(client.gno_home)])
    if rc != 0:
        raise OnyxError(f"gnokey list failed: {err or out}")
    keys: dict[str, tuple[str, str]] = {}
    for line in out.splitlines():
        m = re.match(r"^\d+\.\s+(\S+)\s+\([^)]*\)\s+-\s+addr:\s+(\S+)\s+pub:\s+([^,\s]+)", line.strip())
        if m:
            keys[m.group(1)] = (m.group(2), m.group(3))
    return keys


class Release6Runner(r5.ShowcaseRunner):
    """The release 5 showcase runner, extended with deposit addresses, open grants and a session key."""

    session_agent = False

    # --- small building blocks ---------------------------------------------------------

    def program_id(self, tag: str, dry_default: int) -> int:
        stored = self.evidence.data.get("programs", {}).get(tag, {}).get("id")
        if isinstance(stored, int) and stored > 0:
            return stored
        return dry_default

    def run_send(self, *, step_id: str, program_tag: str, role: str, to_addr: str, amount: int) -> dict[str, Any]:
        """A plain bank transfer from a showcase key, recorded like any other step."""
        existing = self.evidence.find_completed_step(step_id, "bank/send")
        if existing is not None:
            print(f"[resume] {step_id} already sent (height={existing.get('block_height')}, tx={existing.get('tx_hash')})")
            return existing
        signer_key = self.key_for_role[role]
        gas_unit, price_amt, _ = self.client.query_gas_price()
        fee = r5.compute_gas_fee(r5.SEND_GAS_WANTED, gas_unit, price_amt)
        cmd = [
            "maketx", "send",
            "-home", str(self.client.gno_home),
            "-remote", self.client.rpc,
            "-chainid", self.client.chain_id,
            "-to", to_addr,
            "-send", f"{amount}ugnot",
            "-gas-wanted", str(r5.SEND_GAS_WANTED),
            "-gas-fee", f"{fee}ugnot",
            "-simulate", "test",
            "-insecure-password-stdin",
            signer_key,
        ]
        print(f"\n[send] {step_id}: {role} ({signer_key}) -> {to_addr} {amount:,} ugnot (plain bank transfer)")
        if self.client.dry_run:
            print(f"  [broadcast] {r5.format_cmd(['gnokey', *cmd])}")
            return {}
        password = self.client.load_password()
        rc, out, err = self.client.run_gnokey(cmd, stdin_text=f"{password}\n", timeout=120)
        res = self.client.parse_tx_output(rc, out, err)
        if not res.ok:
            raise OnyxError(f"Bank send {step_id} failed: {res.error}\n{res.raw_output}")
        entry = {
            "id": step_id,
            "program": program_tag,
            "module": "bank",
            "pkgpath": "bank/send",
            "function": "send",
            "signer_role": role,
            "signer_key": signer_key,
            "signer_address": self.addrs[role],
            "args": [to_addr, f"{amount}ugnot"],
            "send": f"{amount}ugnot",
            "simulated": False,
            "status": "ok",
            "tx_hash": res.tx_hash_hex,
            "tx_hash_base64": res.tx_hash_b64,
            "tx_url": r5.tx_rpc_url(self.client.rpc, res.tx_hash_hex) if res.tx_hash_hex else None,
            "block_height": res.block_height,
            "gas_wanted": res.gas_wanted,
            "gas_used": res.gas_used,
            "return_data": "",
            "error": None,
            "timestamp": r5.utc_now_iso(),
        }
        self.evidence.record_step(entry)
        print(f"       OK height={res.block_height} tx={res.tx_hash_hex}")
        return entry

    def deposit_address(self, program_id: int, earmark: str, refund_role: str) -> str:
        """Derives a deposit address off-chain and checks it against deposit/v6.DepositAddress."""
        refund_to = self.addrs[refund_role]
        local = derive_deposit_address(self.paths["deposit"], program_id, earmark, refund_to)
        if not self.client.dry_run:
            onchain = self.client.query_eval(
                self.paths["deposit"], f'DepositAddress({program_id}, "{earmark}", address("{refund_to}"))'
            )[0]
            if onchain != local:
                raise OnyxError(f"Deposit address mismatch: chain {onchain}, local derivation {local}")
        deposits = self.evidence.data.setdefault("deposits", {})
        deposits[f"{program_id}/{earmark or 'general'}/{refund_role}"] = {
            "fund": program_id,
            "earmark": earmark,
            "refund_to": refund_to,
            "refund_role": refund_role,
            "subpath": deposit_subpath(program_id, earmark, refund_to),
            "address": local,
            "gnoweb": r5.gnoweb_url(self.client.gnoweb, self.paths["deposit"], f"{program_id}/{earmark or 'general'}/{refund_to}"),
        }
        self.evidence.save()
        return local

    def expect_return(self, entry: dict[str, Any], want: int, label: str) -> None:
        if self.client.dry_run:
            return
        got = r5.parse_first_int_return(entry.get("return_data", ""))
        if got != want:
            raise OnyxError(f"{label}: expected {want}, got {got} ({entry.get('return_data')!r})")

    # --- Fund #1: a deposit address inside the settled story ---------------------------

    def run_tx(self, *, step_id: str, **kwargs: Any) -> dict[str, Any]:
        # Fund #1 is release 5's settled story. A plain bank send joins it right before
        # issuance closes and goes home right after the close is final.
        if step_id == "program_a.create":
            kwargs["call_args"] = [FUND1_TITLE, *kwargs["call_args"][1:]]
        if step_id == "program_a.close_issuance":
            self.run_fund1_deposit_in()
        entry = super().run_tx(step_id=step_id, **kwargs)
        if step_id == "program_a.finalize_close":
            self.run_fund1_deposit_out()
        return entry

    def run_program_a(self) -> int:
        program_id = super().run_program_a()
        self.evidence.data["programs"]["program_a"]["title"] = FUND1_TITLE
        self.evidence.save()
        return program_id

    def run_fund1_deposit_in(self) -> None:
        pid = self.program_id("program_a", 1)
        lane = DEPOSIT_LANE_FUND1
        address = self.deposit_address(pid, lane, "donor")
        self.run_send(step_id="program_a.deposit.bank_send", program_tag="program_a", role="donor",
                      to_addr=address, amount=DEPOSIT_AMOUNT_FUND1)
        sweep = self.run_tx(step_id="program_a.deposit.sweep", program_tag="program_a", module="deposit",
                            func="Sweep", role="keeper", call_args=[str(pid), lane, self.addrs["donor"]])
        self.expect_return(sweep, DEPOSIT_AMOUNT_FUND1, "Fund #1 deposit sweep")

    def run_fund1_deposit_out(self) -> None:
        pid = self.program_id("program_a", 1)
        returned = self.run_tx(step_id="program_a.deposit.return", program_tag="program_a", module="deposit",
                               func="Return", role="keeper", call_args=[str(pid), DEPOSIT_LANE_FUND1, self.addrs["donor"]])
        self.expect_return(returned, DEPOSIT_AMOUNT_FUND1, "Fund #1 deposit return")

    def verify_program_a(self, id_a: int) -> None:
        """Release 5's settled checks, with the deposit's 50,000 ugnot added, plus the deposit's own."""
        if self.client.dry_run:
            print(f"\n[verify] Fund #1 read-only assertions (GetProgram, GetDonor, GetDeposit) for {id_a}")
            return
        treasury = self.paths["treasury"]
        donor_addr, sponsor_addr = self.addrs["donor"], self.addrs["sponsor"]
        prog = r5.decode_program_view(self.client.query_eval(treasury, f"GetProgram({id_a})")[0])
        donor_view = r5.decode_donor_view(self.client.query_eval(treasury, f'GetDonor({id_a}, address("{donor_addr}"))')[0])
        sponsor_view = r5.decode_donor_view(self.client.query_eval(treasury, f'GetDonor({id_a}, address("{sponsor_addr}"))')[0])
        deposit = decode_deposit_view(self.client.query_eval(
            self.paths["deposit"], f'GetDeposit({id_a}, "{DEPOSIT_LANE_FUND1}", address("{donor_addr}"))')[0])
        lanes = {p["Lane"]: p for p in prog["Policies"]}
        reimb, emergency = lanes["reimbursements"]["Earmark"], lanes[DEPOSIT_LANE_FUND1]["Earmark"]
        donor_stakes = {s["Earmark"]: s for s in donor_view["Stakes"]}
        sponsor_stakes = {s["Earmark"]: s for s in sponsor_view["Stakes"]}
        d = DEPOSIT_AMOUNT_FUND1
        checks: list[tuple[str, Any, Any]] = [
            ("Status", prog["Status"], "closed"),
            ("Balance.Funded", prog["Balance"]["Funded"], 900_000 + d),
            ("Balance.Available", prog["Balance"]["Available"], 0),
            ("Balance.Reserved", prog["Balance"]["Reserved"], 0),
            ("Balance.Claimable", prog["Balance"]["Claimable"], 0),
            ("Balance.Paid", prog["Balance"]["Paid"], 900_000 + d),
            ("ActiveReservations", prog["ActiveReservations"], 0),
            ("UnpaidClaims", prog["UnpaidClaims"], 0),
            ("General.Refunded", prog["General"]["Refunded"], 440_000),
            ("Reimbursements.Earmark.Funded", reimb["Balance"]["Funded"], 300_000),
            ("Reimbursements.Earmark.Refunded", reimb["Refunded"], 100_000),
            ("Emergency.Earmark.Funded", emergency["Balance"]["Funded"], d),
            ("Emergency.Earmark.Refunded", emergency["Refunded"], d),
            ("Emergency.Earmark.Contributed", emergency["Contributed"], 0),
            ("Maintenance.Frozen", lanes["maintenance"]["Frozen"], False),
            ("GetDonor(donor).reimbursements.Redeemed", donor_stakes.get("reimbursements", {}).get("Redeemed"), 100_000),
            ("GetDonor(sponsor).general.Redeemed", sponsor_stakes.get("", {}).get("Redeemed"), 440_000),
            ("GetDeposit(donor).Contributed", deposit.get("Contributed"), 0),
            ("GetDeposit(donor).Redeemed", deposit.get("Redeemed"), d),
            ("GetDeposit(donor).Waiting", deposit.get("Waiting"), 0),
            ("GetDeposit(donor).State", deposit.get("State"), "refund"),
        ]
        self.record_assertions("program_a", checks, {"get_program": prog, "get_deposit": deposit})

    def record_assertions(self, tag: str, checks: list[tuple[str, Any, Any]], extra: dict[str, Any]) -> None:
        failures = [(name, actual, want) for name, actual, want in checks if actual != want]
        self.evidence.data.setdefault("assertions", {})[tag] = {
            "passed": not failures,
            "checks": [{"name": n, "ok": a == w, "actual": a, "expected": w} for n, a, w in checks],
            **extra,
        }
        self.evidence.save()
        if failures:
            lines = "\n".join(f"  FAIL {n}: actual={a!r}, expected={w!r}" for n, a, w in failures)
            raise OnyxError(f"{tag} assertions failed:\n{lines}")
        print(f"[verify] {tag}: all {len(checks)} assertions passed")

    # --- Fund #3: the agent proposes once through a session key ------------------------

    def run_program_b(self, id_a: int, tag: str = "program_b", schedule: tuple[str, str, str] = ("200000", "800000", "200000"),
                      hold: str = "150000", title: str = "Gno Ecosystem Q1 Earmarked Grant") -> int:
        if tag == "program_b":
            title = FUND2_TITLE
        program_id = super().run_program_b(id_a, tag=tag, schedule=schedule, hold=hold, title=title)
        if self.session_agent:
            self.run_agent_session(program_id, tag, hold)
        return program_id

    def ensure_session_key(self) -> tuple[str, str]:
        keys = gnokey_keys_with_pubkeys(self.client)
        if SESSION_KEY not in keys:
            if self.client.dry_run:
                print(f"  [key] would create {SESSION_KEY} (gnokey generate + gnokey add --recover)")
                return f"<addr:{SESSION_KEY}>", "<pubkey>"
            password = self.client.load_password()
            rc, out, err = self.client.run_gnokey(["generate", "-home", str(self.client.gno_home)])
            if rc != 0:
                raise OnyxError(f"gnokey generate failed: {err or out}")
            mnemonic = " ".join(out.strip().split())
            secrets_dir = self.client.secrets_dir
            secrets_dir.mkdir(parents=True, exist_ok=True)
            os.chmod(secrets_dir, stat.S_IRWXU)
            path = secrets_dir / f"{SESSION_KEY}.mnemonic"
            fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(mnemonic + "\n")
            rc, out, err = self.client.run_gnokey(
                ["add", "-home", str(self.client.gno_home), "--recover", "--insecure-password-stdin", SESSION_KEY],
                stdin_text=f"{mnemonic}\n{password}\n{password}\n",
                secrets=[mnemonic, password],
            )
            if rc != 0:
                raise OnyxError(f"gnokey add failed for {SESSION_KEY}: {err or out}")
            keys = gnokey_keys_with_pubkeys(self.client)
        return keys[SESSION_KEY]

    def session_tx(self, args: list[str], *, broadcast: bool) -> r5.TxResult:
        """Runs a maketx command whose last argument is the signing key. Gas comes from a simulation
        first, as for every other step; with broadcast=False only the simulation runs."""
        gas_unit, price_amt, _ = self.client.query_gas_price()
        password = self.client.load_password()

        def build(gas: int, simulate: str) -> list[str]:
            fee = r5.compute_gas_fee(gas, gas_unit, price_amt)
            return [*args[:-1], "-gas-wanted", str(gas), "-gas-fee", f"{fee}ugnot",
                    "-simulate", simulate, "-insecure-password-stdin", args[-1]]

        if self.client.dry_run:
            print(f"  [{'broadcast' if broadcast else 'simulate-only'}] {r5.format_cmd(['gnokey', *build(r5.SIM_CALL_GAS_WANTED, 'only')])}")
            return r5.TxResult(not broadcast, None, None, None, None, None, "", None, "")
        rc, out, err = self.client.run_gnokey(build(r5.SIM_CALL_GAS_WANTED, "only"), stdin_text=f"{password}\n", timeout=180)
        sim = self.client.parse_tx_output(rc, out, err)
        if not broadcast or not sim.ok or sim.gas_used is None:
            return sim
        gas = r5.ceil_gas_wanted(sim.gas_used, factor=1.3, floor_gas=500_000)
        rc, out, err = self.client.run_gnokey(build(gas, "test"), stdin_text=f"{password}\n", timeout=180)
        return self.client.parse_tx_output(rc, out, err)

    def tx_record(self, res: r5.TxResult, **extra: Any) -> dict[str, Any]:
        return {
            "status": "ok" if res.ok else "error",
            "tx_hash": res.tx_hash_hex,
            "tx_url": r5.tx_rpc_url(self.client.rpc, res.tx_hash_hex) if res.tx_hash_hex else None,
            "block_height": res.block_height,
            "gas_used": res.gas_used,
            "return_data": res.return_data,
            "error": res.error,
            "timestamp": r5.utc_now_iso(),
            **extra,
        }

    def run_agent_session(self, program_id: int, tag: str, hold: str) -> None:
        """Fence one: a gnokey session key that may only call optimistic/v6, with a spend limit.
        Fence two: the agent team's caps and the guardians' veto. The realm sees the master address."""
        record = self.evidence.data.setdefault("agent_session", {})
        if record.get("proposal", {}).get("status") == "ok":
            print(f"[resume] {tag} session-key proposal already recorded")
            return
        optimistic = self.paths["optimistic"]
        session_addr, session_pub = self.ensure_session_key()
        master_key, master_addr = self.key_for_role["agent"], self.addrs["agent"]
        base = ["-home", str(self.client.gno_home), "-remote", self.client.rpc, "-chainid", self.client.chain_id]
        allow = f"vm/exec:{optimistic}"
        print(f"\n[session] {master_key} lets {SESSION_KEY} ({session_addr}) call only {allow} for {SESSION_EXPIRY}")
        record.update({"master": master_addr, "session_key": SESSION_KEY, "session_address": session_addr,
                       "allow_paths": [allow], "expires": SESSION_EXPIRY, "spend_limit": SESSION_SPEND_LIMIT,
                       "fund": program_id, "lane": AGENT_LANE_NAME})

        if record.get("create", {}).get("status") != "ok":
            create = ["maketx", "session", "create", *base, "-pubkey", session_pub, "-allow-paths", allow,
                      "-expires-at", SESSION_EXPIRY, "-spend-limit", SESSION_SPEND_LIMIT, master_key]
            res = self.session_tx(create, broadcast=True)
            if self.client.dry_run:
                return
            record["create"] = self.tx_record(res)
            self.evidence.save()
            if not res.ok:
                print(f"  [session] onyx-1 did not create the session: {res.error}. The showcase continues without it.")
                return
            print(f"       OK height={res.block_height} tx={res.tx_hash_hex}")

        # Out of scope: the session key cannot even move 1 ugnot of the agent's own coins.
        if record.get("outside_scope", {}).get("status") != "refused":
            outside = ["maketx", "send", *base, "-to", self.addrs["keeper"], "-send", "1ugnot", "-master", master_key, SESSION_KEY]
            res = self.session_tx(outside, broadcast=False)
            refused = (not res.ok) and "not permitted by session" in (res.raw_output or "")
            record["outside_scope"] = {"status": "refused" if refused else ("UNEXPECTED_OK" if res.ok else "error"),
                                       "msg": "bank/send 1ugnot", "error": res.error,
                                       "height": None if self.client.dry_run else self.client.latest_block_height()}
            self.evidence.save()
            if not refused:
                raise OnyxError(f"Expected the session key's bank send to be refused by AllowPaths, got: {res.error or 'OK'}")
            print(f"  [session] bank send refused for the session key: {res.error}")

        # In scope: a proposal under the agent team's caps, signed by the session key.
        memo = "Indexer credits for the grants dashboard"
        item = 4  # after the agent's three release 5 style proposals
        proof = self.agent_decision(step_id=f"{tag}.agent.session_propose", program_id=program_id, item=item,
                                    recipient_role="payee2", amount=20_000, memo=memo,
                                    reason="Signed with a session key that may only call optimistic/v6. CheckSpend allows it and it is under the item cap.")
        propose = ["maketx", "call", *base, "-pkgpath", optimistic, "-func", "Propose",
                   "-args", str(program_id), "-args", AGENT_LANE_NAME, "-args", self.addrs["payee2"], "-args", "20000",
                   "-args", hold, "-args", proof, "-args", memo, "-master", master_key, SESSION_KEY]
        res = self.session_tx(propose, broadcast=True)
        got_item = r5.parse_first_int_return(res.return_data or "") or item
        record["proposal"] = self.tx_record(res, item=got_item, amount=20_000, recipient_role="payee2", memo=memo)
        self.evidence.save()
        if not res.ok:
            raise OnyxError(f"Session-key proposal failed: {res.error}\n{res.raw_output}")
        if got_item != item:
            entry = self.evidence.data.get("agent_records", {}).get(f"{tag}.agent.session_propose")
            if entry:
                entry["item"] = got_item
                entry["commitment"] = r5.evidence_commitment(program_id, AGENT_LANE_NAME, got_item, entry["proof_digest"])
        proposal = self.client.query_eval(optimistic, f'GetProposal({program_id}, "{AGENT_LANE_NAME}", {got_item})')[0]
        reservation = proposal[6] if len(proposal) > 6 else []
        record["proposal"]["recipient"] = reservation[2] if len(reservation) > 2 else None
        record["proposal"]["gnoweb"] = r5.gnoweb_url(self.client.gnoweb, optimistic, f"{program_id}/{AGENT_LANE_NAME}/{got_item}")
        record["proposal"]["note"] = "The tx was signed by the session key; Propose saw the master address, the team's proposer."
        self.evidence.save()
        print(f"       OK item={got_item} height={res.block_height} tx={res.tx_hash_hex}")

    # --- Fund #4: the open micro-grants pool -------------------------------------------

    def run_grants_pool(self, *, tag: str, title: str, schedule: tuple[str, str, str], hold: str) -> int:
        print("\n============================================================")
        print(f"Fund #4: {title}")
        print("============================================================")
        create = self.run_tx(step_id=f"{tag}.create", program_tag=tag, module="treasury", func="CreateProgram",
                             role="sponsor", call_args=[title, "", "0", *schedule, "10"])
        pid = self.resolve_program_id(tag, create, dry_default=4)
        self.evidence.data["programs"][tag] = {**self.evidence.data["programs"].get(tag, {}), "id": pid,
                                                "pkgpath": self.paths["treasury"], "title": title, "status_goal": "active"}
        self.evidence.save()
        sid = str(pid)
        reviewers = ",".join(self.addrs[r] for r in ("reviewer1", "reviewer2", "reviewer3"))
        for lane in GRANT_LANES:
            self.run_tx(step_id=f"{tag}.add_policy.{lane}", program_tag=tag, module="treasury", func="AddPolicy",
                        role="sponsor", call_args=[sid, lane, self.paths["open_grants"], GRANT_PERIOD_CAP, GRANT_ITEM_CAP, "false"])
        for lane in GRANT_LANES:
            self.run_tx(step_id=f"{tag}.configure.{lane}", program_tag=tag, module="open_grants", func="Configure",
                        role="sponsor", call_args=[sid, lane, reviewers, "2", GRANT_MAX_OPEN, hold])
        self.run_tx(step_id=f"{tag}.open", program_tag=tag, module="treasury", func="Open", role="sponsor",
                    call_args=[sid], send="300000ugnot")

        # A community earmark that arrives as a plain bank send to a deposit address.
        address = self.deposit_address(pid, "docs", "donor")
        self.run_send(step_id=f"{tag}.docs.deposit_send", program_tag=tag, role="donor", to_addr=address, amount=200_000)
        sweep = self.run_tx(step_id=f"{tag}.docs.deposit_sweep", program_tag=tag, module="deposit", func="Sweep",
                            role="keeper", call_args=[sid, "docs", self.addrs["donor"]])
        self.expect_return(sweep, 200_000, "Fund #4 deposit sweep")
        self.run_tx(step_id=f"{tag}.fund_earmark_tooling", program_tag=tag, module="treasury", func="Fund",
                    role="donor", call_args=[sid, "tooling"], send="100000ugnot")

        # An outside applicant gets a partial grant and collects it.
        docs_memo = "Indonesian translation of the Gno.land docs"
        docs_proof = r5.proof_digest(tag, "docs", 1)
        docs_ev = r5.evidence_commitment(pid, "docs", 1, docs_proof)
        self.run_tx(step_id=f"{tag}.docs.apply_1", program_tag=tag, module="open_grants", func="Apply",
                    role="applicant1", call_args=[sid, "docs", "60000", hold, docs_proof, docs_memo])
        self.run_tx(step_id=f"{tag}.docs.partial_1_reviewer1", program_tag=tag, module="open_grants",
                    func="ApprovePartial", role="reviewer1",
                    call_args=[sid, "docs", "1", docs_ev, "50000", "Core concepts first, the rest next round"])
        self.run_tx(step_id=f"{tag}.docs.approve_1_reviewer2", program_tag=tag, module="open_grants", func="Approve",
                    role="reviewer2", call_args=[sid, "docs", "1", docs_ev])
        self.run_tx(step_id=f"{tag}.docs.withdraw_1", program_tag=tag, module="treasury", func="Withdraw",
                    role="applicant1", call_args=[sid, "docs", "1"])
        self.run_expected_sim_error(step_id=f"{tag}.docs.sim_item_cap", program_tag=tag, module="open_grants",
                                    func="Apply", role="applicant1",
                                    call_args=[sid, "docs", "150000", hold, r5.proof_digest(tag, "docs", 2), "Full docs rewrite"],
                                    expected_error="item cap exceeded")

        # A second applicant waits for review: one approval of the two needed.
        tool_memo = "gnokey session-key helper for AI agents"
        tool_proof = r5.proof_digest(tag, "tooling", 1)
        tool_ev = r5.evidence_commitment(pid, "tooling", 1, tool_proof)
        self.run_tx(step_id=f"{tag}.tooling.apply_1", program_tag=tag, module="open_grants", func="Apply",
                    role="applicant2", call_args=[sid, "tooling", "80000", hold, tool_proof, tool_memo])
        self.run_tx(step_id=f"{tag}.tooling.approve_1_reviewer1", program_tag=tag, module="open_grants", func="Approve",
                    role="reviewer1", call_args=[sid, "tooling", "1", tool_ev])
        self.run_expected_sim_error(step_id=f"{tag}.tooling.sim_second_open", program_tag=tag, module="open_grants",
                                    func="Apply", role="applicant2",
                                    call_args=[sid, "tooling", "10000", hold, r5.proof_digest(tag, "tooling", 9), "Second request"],
                                    expected_error="you already have an open application in this lane")

        # A reviewer may apply too, but never reviews their own application.
        own_proof = r5.proof_digest(tag, "tooling", 2)
        own_ev = r5.evidence_commitment(pid, "tooling", 2, own_proof)
        self.run_tx(step_id=f"{tag}.tooling.apply_2_reviewer3", program_tag=tag, module="open_grants", func="Apply",
                    role="reviewer3", call_args=[sid, "tooling", "20000", hold, own_proof, "Review dashboard for open grants"])
        self.run_expected_sim_error(step_id=f"{tag}.tooling.sim_self_review", program_tag=tag, module="open_grants",
                                    func="Approve", role="reviewer3", call_args=[sid, "tooling", "2", own_ev],
                                    expected_error="reviewers cannot review their own application")
        self.verify_grants_pool(pid, tag)
        return pid

    def verify_grants_pool(self, pid: int, tag: str) -> None:
        if self.client.dry_run:
            print(f"\n[verify] Fund #4 read-only assertions for {pid}")
            return
        og, treasury = self.paths["open_grants"], self.paths["treasury"]
        prog = r5.decode_program_view(self.client.query_eval(treasury, f"GetProgram({pid})")[0])
        docs = decode_application_view(self.client.query_eval(og, f'GetApplication({pid}, "docs", 1)')[0])
        tooling = decode_application_view(self.client.query_eval(og, f'GetApplication({pid}, "tooling", 1)')[0])
        own = decode_application_view(self.client.query_eval(og, f'GetApplication({pid}, "tooling", 2)')[0])
        open_tooling = self.client.query_eval(og, f'OpenApplications({pid}, "tooling")')[0]
        lanes = {p["Lane"]: p for p in prog["Policies"]}
        checks: list[tuple[str, Any, Any]] = [
            ("Status", prog["Status"], "active"),
            ("docs earmark funded through the deposit address", lanes["docs"]["Earmark"]["Balance"]["Funded"], 200_000),
            ("tooling earmark funded directly", lanes["tooling"]["Earmark"]["Balance"]["Funded"], 100_000),
            ("docs #1 status", docs["Reservation"].get("Status"), "approved"),
            ("docs #1 granted", docs["Reservation"].get("Amount"), 50_000),
            ("docs #1 requested", docs["Reservation"].get("Requested"), 60_000),
            ("docs #1 paid", docs["Reservation"].get("Paid"), True),
            ("docs #1 applicant", docs.get("Applicant"), self.addrs["applicant1"]),
            ("tooling #1 waiting", tooling["Reservation"].get("Status"), "reserved"),
            ("tooling #2 applicant is reviewer3", own.get("Applicant"), self.addrs["reviewer3"]),
            ("open tooling applications", open_tooling, [1, 2]),
        ]
        self.record_assertions(tag, checks, {"get_program": prog})

    def grants_urls(self, pid: int) -> dict[str, str]:
        g, og, t, dep = self.client.gnoweb, self.paths["open_grants"], self.paths["treasury"], self.paths["deposit"]
        donor = self.addrs["donor"]
        return {
            "program": r5.gnoweb_url(g, t, f"{pid}"),
            "open_grants_docs": r5.gnoweb_url(g, og, f"{pid}/docs"),
            "open_grants_tooling": r5.gnoweb_url(g, og, f"{pid}/tooling"),
            "partial_grant": r5.gnoweb_url(g, og, f"{pid}/docs/1"),
            "waiting_application": r5.gnoweb_url(g, og, f"{pid}/tooling/1"),
            "reviewer_application": r5.gnoweb_url(g, og, f"{pid}/tooling/2"),
            "deposit_fund": r5.gnoweb_url(g, dep, f"{pid}"),
            "deposit_docs_donor": r5.gnoweb_url(g, dep, f"{pid}/docs/{donor}"),
            "check_docs_item_cap": r5.gnoweb_url(g, t, f"{pid}/check/docs/150000"),
        }

    def live_urls(self, id_b: int) -> dict[str, str]:
        urls = super().live_urls(id_b)
        t = self.paths["treasury"]
        urls["donor_receipt_invalid_address"] = r5.gnoweb_url(self.client.gnoweb, t, f"{id_b}/donor/g1notanaddress")
        return urls


AGENT_LANE_NAME = r5.AGENT_LANE
r5.ShowcaseRunner = Release6Runner


def init_evidence(client: r5.OnyxClient, path: Path) -> r5.EvidenceStore:
    store = r5.EvidenceStore(path, rpc=client.rpc, chain_id=client.chain_id, gnoweb=client.gnoweb, dry_run=client.dry_run)
    store.data["release"] = 6
    store.data.setdefault("budget_package", "gno.land/p/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/budget/v4")
    store.save()
    return store


def require_live(client: r5.OnyxClient, paths: dict[str, str], names: tuple[str, ...] = CORE_PACKAGES) -> None:
    if client.dry_run:
        return
    for name in names:
        meta = client.query_pkg_meta(paths[name])
        if str(meta.get("status", "")).lower() != "live":
            raise OnyxError(f"Package {name} ({paths[name]}) is not live (status={meta.get('status')}); run `deploy` first.")


def showcase_addresses(client: r5.OnyxClient) -> dict[str, str]:
    keys = client.list_keys()
    addrs: dict[str, str] = {}
    for spec in SHOWCASE_ACCOUNTS:
        if spec.key not in keys and not client.dry_run:
            raise OnyxError(f"Missing showcase key {spec.key} (run `accounts` first)")
        addrs[spec.role] = keys.get(spec.key, f"<addr:{spec.key}>")
    return addrs


def cmd_deploy(client: r5.OnyxClient, args: argparse.Namespace) -> int:
    print("=== Release 6: budget/v4 is reused; every other package is v6 ===")
    init_evidence(client, Path(args.evidence))
    skip = set(args.skip or ())
    unknown = skip - {spec.name for spec in PACKAGE_ORDER}
    if unknown:
        raise OnyxError(f"Unknown package(s) for --skip: {', '.join(sorted(unknown))}")
    if skip:
        # A package waiting for a GPAS approver blocks the ones after it; --skip deploys the rest meanwhile.
        print(f"Skipping: {', '.join(sorted(skip))}")
        r5.PACKAGE_ORDER = tuple(spec for spec in PACKAGE_ORDER if spec.name not in skip)
    # A package that was submitted in an earlier run is only polled now, so r5 records it without its
    # addpkg transaction. Keep the transaction fields and the parked-submission notes from the earlier record.
    tx_keys = ("tx_hash", "tx_url", "gas_wanted", "gas_used", "submitted_height", "parked_submissions", "parked_reason")
    before = json.loads(Path(args.evidence).read_text()).get("packages", {}) if Path(args.evidence).exists() else {}
    try:
        return r5.cmd_deploy(client, args)
    finally:
        r5.PACKAGE_ORDER = PACKAGE_ORDER
        if not client.dry_run:
            # Also on a timeout or an interrupt: r5 has already rewritten the records it skipped.
            evidence = init_evidence(client, Path(args.evidence))
            for name, rec in evidence.data.get("packages", {}).items():
                old = before.get(name, {})
                for key in tx_keys:
                    if key in old and key not in rec:
                        rec[key] = old[key]
            evidence.save()


# Funds #1-#3 only use the release 5 policy set and the deposit realm; open_grants is Fund #4's.
SHOWCASE_PACKAGES = tuple(name for name in CORE_PACKAGES if name != "open_grants")


def cmd_showcase(client: r5.OnyxClient, args: argparse.Namespace) -> int:
    paths = r5.load_package_paths(include_examples=False)
    require_live(client, paths, SHOWCASE_PACKAGES)
    init_evidence(client, Path(args.evidence))
    return r5.cmd_showcase(client, args)


def cmd_live_showcase(client: r5.OnyxClient, args: argparse.Namespace) -> int:
    paths = r5.load_package_paths(include_examples=False)
    require_live(client, paths, SHOWCASE_PACKAGES)
    init_evidence(client, Path(args.evidence))
    Release6Runner.session_agent = not args.skip_session
    return r5.cmd_live_showcase(client, args)


def cmd_grants(client: r5.OnyxClient, args: argparse.Namespace) -> int:
    paths = r5.load_package_paths(include_examples=False)
    require_live(client, paths)
    evidence = init_evidence(client, Path(args.evidence))
    if int(args.hold_blocks) > int(args.max_hold):
        raise OnyxError("--hold-blocks must not exceed --max-hold")
    runner = Release6Runner(client, evidence, paths, showcase_addresses(client))
    pid = runner.run_grants_pool(tag=args.tag, title=args.title,
                                 schedule=(str(args.period_blocks), str(args.issue_blocks), str(args.max_hold)),
                                 hold=str(args.hold_blocks))
    evidence.data.setdefault("urls", {})[args.tag] = runner.grants_urls(pid)
    evidence.save()
    print(f"\n[{args.tag}] Fund #{pid}")
    for key, url in evidence.data["urls"][args.tag].items():
        print(f"  {key:<28} {url}")
    return 0


def cmd_verify(client: r5.OnyxClient, args: argparse.Namespace) -> int:
    """Read-only: the v6 pages render on Onyx and the live refusals still hold."""
    paths = r5.load_package_paths(include_examples=False)
    evidence = init_evidence(client, Path(args.evidence))
    programs = evidence.data.get("programs", {})
    addrs = showcase_addresses(client)
    treasury, deposit, og = paths["treasury"], paths["deposit"], paths["open_grants"]
    live = programs.get("program_c", {}).get("id")
    settled = programs.get("program_a", {}).get("id")
    grants = programs.get("program_d", {}).get("id")
    if not (live and settled and grants):
        raise OnyxError("Run showcase, live-showcase and grants before verify")
    pages: list[tuple[str, str, str, str]] = [
        ("donor page (valid donor)", treasury, f"{live}/donor/{addrs['donor']}", "Donor Receipt"),
        ("donor page (invalid address)", treasury, f"{live}/donor/g1notanaddress", "Invalid Gno address."),
        ("deposit page (Fund #1, returned)", deposit, f"{settled}/{DEPOSIT_LANE_FUND1}/{addrs['donor']}", "Deposit address"),
        ("deposit page (Fund #4 docs)", deposit, f"{grants}/docs/{addrs['donor']}", "Deposit address"),
        ("open grants team (Fund #4 docs)", og, f"{grants}/docs", "Open grants"),
        ("open grants partial grant", og, f"{grants}/docs/1", "Grant application 1"),
        ("directory", treasury, "", "# Earmarked"),
    ]
    results = []
    for name, pkg, suffix, want in pages:
        try:
            page = client.query_render(pkg, suffix)
            ok = want in page
            detail = "" if ok else page[:300]
        except OnyxError as exc:
            ok, detail = False, str(exc)[:300]
        results.append({"name": name, "url": r5.gnoweb_url(client.gnoweb, pkg, suffix), "expect": want, "ok": ok, "detail": detail})
        print(f"[{'ok' if ok else 'FAIL'}] {name}: {results[-1]['url']}")
    checks = [
        ("maintenance", 300000, "earmarked_elsewhere"),
        ("maintenance", 150000, "reserve_floor"),
        ("agent", 80000, "item_cap"),
        ("reimbursements", 300000, ""),
        ("emergency", 150000, ""),
    ]
    for lane, amount, binding in checks:
        check = r5.decode_spend_check(client.query_eval(treasury, f'CheckSpend({live}, "{lane}", {amount})')[0])
        ok = (check.get("Allowed") is (binding == "")) and (binding == "" or check.get("BindingConstraint") == binding)
        results.append({"name": f"CheckSpend({live}, {lane}, {amount})", "ok": ok, "expect": binding or "allowed",
                        "actual": check.get("BindingConstraint") if not check.get("Allowed") else "allowed",
                        "url": r5.gnoweb_url(client.gnoweb, treasury, f"{live}/check/{lane}/{amount}")})
        print(f"[{'ok' if ok else 'FAIL'}] CheckSpend {lane} {amount}: {results[-1]['actual']}")
    evidence.data.setdefault("assertions", {})["v6_pages"] = {"passed": all(r["ok"] for r in results), "checks": results,
                                                              "height": None if client.dry_run else client.latest_block_height()}
    evidence.save()
    return 0 if all(r["ok"] for r in results) else 1


def build_parser() -> argparse.ArgumentParser:
    root_common = argparse.ArgumentParser(add_help=False)
    r5.add_common_flags(root_common, suppress_defaults=False)
    sub_common = argparse.ArgumentParser(add_help=False)
    r5.add_common_flags(sub_common, suppress_defaults=True)
    parser = argparse.ArgumentParser(description="Deploy and showcase Earmarked release 6 on Onyx (onyx-1).", parents=[root_common])
    sub = parser.add_subparsers(dest="command", required=True)

    p_acc = sub.add_parser("accounts", parents=[sub_common], help="Create missing showcase keys and top up balances from the deployer")
    p_acc.add_argument("--default-gnot", type=float, default=5.0)
    p_acc.add_argument("--high-gnot", type=float, default=10.0)
    p_acc.add_argument("--skip-fund", action="store_true")

    p_dep = sub.add_parser("deploy", parents=[sub_common], help="Deploy the v6 packages in dependency order and wait for GPAS live")
    p_dep.add_argument("--skip-examples", action="store_true")
    p_dep.add_argument("--skip", action="append", metavar="NAME",
                       help="Leave this package out (repeatable), e.g. one still waiting for a GPAS approver")
    p_dep.add_argument("--deposit-multiplier", type=float, default=5.0)
    p_dep.add_argument("--activation-timeout", type=int, default=1800)

    sub.add_parser("showcase", parents=[sub_common], help="Fund #1 (settled, with a deposit address) and Fund #2 (live)")

    p_live = sub.add_parser("live-showcase", parents=[sub_common], help="Fund #3: the live judge fund, with a session-key agent proposal")
    p_live.add_argument("--tag", default="program_c")
    p_live.add_argument("--title", default="Gno Ecosystem Q1 Earmarked Grant")
    p_live.add_argument("--period-blocks", type=int, default=1_000_000)
    p_live.add_argument("--issue-blocks", type=int, default=3_000_000)
    p_live.add_argument("--max-hold", type=int, default=1_000_000)
    p_live.add_argument("--hold-blocks", type=int, default=900_000)
    p_live.add_argument("--skip-session", action="store_true", help="Do not create or use the agent's session key")

    p_grants = sub.add_parser("grants", parents=[sub_common], help="Fund #4: the Gnome Tavern Open Micro-Grants Pool")
    p_grants.add_argument("--tag", default="program_d")
    p_grants.add_argument("--title", default=GRANTS_TITLE)
    p_grants.add_argument("--period-blocks", type=int, default=1_000_000)
    p_grants.add_argument("--issue-blocks", type=int, default=3_000_000)
    p_grants.add_argument("--max-hold", type=int, default=1_000_000)
    p_grants.add_argument("--hold-blocks", type=int, default=900_000)

    sub.add_parser("verify", parents=[sub_common], help="Read-only checks of the v6 pages and live refusals")

    p_stat = sub.add_parser("status", parents=[sub_common], help="Balances, package status and evidence summary")
    p_stat.add_argument("--default-gnot", type=float, default=5.0)
    p_stat.add_argument("--high-gnot", type=float, default=10.0)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    client = r5.OnyxClient(rpc=args.rpc, chain_id=args.chain_id, gnoweb=args.gnoweb, gno_home=args.home,
                           deployer_key=args.deployer_key, dry_run=bool(args.dry_run))
    commands = {
        "accounts": r5.cmd_accounts,
        "deploy": cmd_deploy,
        "showcase": cmd_showcase,
        "live-showcase": cmd_live_showcase,
        "grants": cmd_grants,
        "verify": cmd_verify,
        "status": r5.cmd_status,
    }
    try:
        return commands[args.command](client, args)
    except OnyxError as exc:
        print(f"\nERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
