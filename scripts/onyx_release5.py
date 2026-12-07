#!/usr/bin/env python3
"""Deployment and on-chain showcase tool for Earmarked release 5 on Onyx (onyx-1).

Python 3 standard library only. Runs `gnokey` via subprocess with argument lists
(never shell=True), passes passphrases on stdin with `-insecure-password-stdin`,
and redacts secrets from all captured output and logs.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import math
import os
import re
import secrets
import shlex
import shutil
import stat
import subprocess
import sys
import time
import tomllib
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_RPC = "https://rpc.onyx.testnets.gno.land:443"
DEFAULT_CHAIN_ID = "onyx-1"
DEFAULT_GNOWEB = "https://onyx.testnets.gno.land"
GPAS_URL = "https://gpas.onyx.testnets.gno.land/"
DEFAULT_GNO_HOME = Path.home() / ".config" / "gno"
DEFAULT_SECRETS_SUBDIR = "earmarked"
DEFAULT_DEPLOYER_KEY = "earmarked-deployer"
DEFAULT_DEPLOYER_ADDR = "g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6"
DEFAULT_EVIDENCE_PATH = REPO_ROOT / "docs" / "evidence" / "release-5.json"

UGNOT_PER_GNOT = 1_000_000
DEFAULT_STORAGE_PRICE_UGNOT = 100
DEFAULT_GAS_PRICE_GAS = 1000
DEFAULT_GAS_PRICE_AMOUNT = 1
DEFAULT_GAS_FEE_FLOOR_UGNOT = 10_000
SIM_ADDPKG_GAS_WANTED = 250_000_000
SIM_CALL_GAS_WANTED = 60_000_000
SEND_GAS_WANTED = 2_000_000

EVIDENCE_DOMAIN = "shared-budget/v1"


@dataclass(frozen=True)
class AccountSpec:
    role: str
    key: str
    default_gnot: float


SHOWCASE_ACCOUNTS: tuple[AccountSpec, ...] = (
    AccountSpec("sponsor", "earmarked-sponsor", 10.0),
    AccountSpec("donor", "earmarked-donor", 10.0),
    AccountSpec("clerk", "earmarked-clerk", 5.0),
    AccountSpec("finance", "earmarked-finance", 5.0),
    AccountSpec("coordinator", "earmarked-coordinator", 5.0),
    AccountSpec("reviewer1", "earmarked-reviewer1", 5.0),
    AccountSpec("reviewer2", "earmarked-reviewer2", 5.0),
    AccountSpec("reviewer3", "earmarked-reviewer3", 5.0),
    AccountSpec("requester", "earmarked-requester", 5.0),
    AccountSpec("petty", "earmarked-petty", 5.0),
    AccountSpec("proposer", "earmarked-proposer", 5.0),
    AccountSpec("guardian1", "earmarked-guardian1", 5.0),
    AccountSpec("guardian2", "earmarked-guardian2", 5.0),
    AccountSpec("payee1", "earmarked-payee1", 5.0),
    AccountSpec("payee2", "earmarked-payee2", 5.0),
    # The AI agent's own bounded key: proposer on the optimistic "agent" lane only.
    AccountSpec("agent", "earmarked-agent", 5.0),
    # Any account may settle an optimistic proposal once its challenge window ends.
    AccountSpec("keeper", "earmarked-keeper", 5.0),
)

# Program B's "agent" lane: an AI agent spends from a small earmark like a company card.
# Guardians can veto each proposal during AGENT_CHALLENGE_BLOCKS; after that anyone may settle it.
AGENT_LANE = "agent"
AGENT_PERIOD_CAP = 150_000
AGENT_ITEM_CAP = 50_000
AGENT_EARMARK = 150_000
AGENT_CHALLENGE_BLOCKS = 30


@dataclass(frozen=True)
class PackageSpec:
    name: str
    rel_dir: str
    is_example: bool = False


PACKAGE_ORDER: tuple[PackageSpec, ...] = (
    PackageSpec("budget", "contracts/budget"),
    PackageSpec("treasury", "contracts/treasury"),
    PackageSpec("maintenance", "contracts/maintenance"),
    PackageSpec("reimbursements", "contracts/reimbursements"),
    PackageSpec("optimistic", "contracts/optimistic"),
    PackageSpec("escalation", "contracts/escalation"),
    PackageSpec("custom_policy", "examples/custom_policy", is_example=True),
    PackageSpec("dao_sponsor", "examples/dao_sponsor", is_example=True),
)


class OnyxError(RuntimeError):
    """Raised when an Onyx CLI, RPC, deployment, or assertion step fails."""


# ---------------------------------------------------------------------------
# Utility helpers
# ---------------------------------------------------------------------------

def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def format_gnot(ugnot: int) -> str:
    return f"{ugnot / UGNOT_PER_GNOT:,.6f} GNOT ({ugnot:,} ugnot)"


def format_cmd(args: list[str]) -> str:
    return " ".join(shlex.quote(a) for a in args)


def redact_secrets(text: str, secrets: list[str]) -> str:
    out = text
    for secret in secrets:
        if secret:
            out = out.replace(secret, "[REDACTED]")
    return out


def proof_digest(program_label: str, lane: str, item: int) -> str:
    material = f"earmarked-release5-onyx\n{program_label}\n{lane}\n{item}\n"
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


def evidence_commitment(program_id: int, lane: str, item_id: int, proof: str) -> str:
    material = f"{EVIDENCE_DOMAIN}\n{program_id}\n{lane}\n{item_id}\n{proof}\n"
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


def content_proof_digest(content: str, nonce: str) -> str:
    """The app's proof digest (lib/evidence.ts): SHA-256 over the 32 nonce bytes, then the file bytes."""
    return hashlib.sha256(bytes.fromhex(nonce) + content.encode("utf-8")).hexdigest()


def gnoweb_url(gnoweb_base: str, pkgpath: str, suffix: str = "") -> str:
    rel = pkgpath.removeprefix("gno.land")
    if not rel.startswith("/"):
        rel = "/" + rel
    base = gnoweb_base.rstrip("/") + rel
    if suffix:
        return f"{base}:{suffix.lstrip(':')}"
    return base


def tx_rpc_url(rpc: str, tx_hash_hex: str) -> str:
    base = rpc.rstrip("/")
    if base.endswith(":443") and base.startswith("https://"):
        base = base[:-4]
    return f"{base}/tx?hash={tx_hash_hex}"


def b64_hash_to_hex(hash_str: str) -> str:
    cleaned = hash_str.strip()
    if cleaned.startswith("0x") or cleaned.startswith("0X"):
        return "0x" + cleaned[2:].lower()
    if re.fullmatch(r"[0-9a-fA-F]{64}", cleaned):
        return "0x" + cleaned.lower()
    try:
        raw = base64.b64decode(cleaned, validate=True)
        return "0x" + raw.hex()
    except Exception:
        return cleaned


def load_package_paths(include_examples: bool = True) -> dict[str, str]:
    paths: dict[str, str] = {}
    for spec in PACKAGE_ORDER:
        if spec.is_example and not include_examples:
            continue
        toml_path = REPO_ROOT / spec.rel_dir / "gnomod.toml"
        if not toml_path.is_file():
            raise OnyxError(f"Missing gnomod.toml at {toml_path}")
        data = tomllib.loads(toml_path.read_text(encoding="utf-8"))
        module = data.get("module")
        if not isinstance(module, str) or not module.strip():
            raise OnyxError(f"Invalid or missing module in {toml_path}")
        paths[spec.name] = module.strip()
    return paths


def package_source_bytes(pkg_dir: Path) -> int:
    """Total byte size of deployable files in pkg_dir (excluding *_test.gno / *_filetest.gno)."""
    total = 0
    for entry in sorted(pkg_dir.iterdir()):
        if not entry.is_file():
            continue
        name = entry.name
        if name.startswith(".") or name.endswith("_test.gno") or name.endswith("_filetest.gno"):
            continue
        total += entry.stat().st_size
    return total


def compute_max_deposit(pkg_bytes: int, storage_price_ugnot: int, multiplier: float = 5.0) -> int:
    """Compute a generous storage deposit cap rounded up to 100,000 ugnot."""
    raw = int(math.ceil(pkg_bytes * storage_price_ugnot * multiplier)) + 5_000_000
    floored = max(10_000_000, raw)
    return int(math.ceil(floored / 100_000) * 100_000)


def compute_gas_fee(
    gas_wanted: int,
    gas_unit: int = DEFAULT_GAS_PRICE_GAS,
    price_amount: int = DEFAULT_GAS_PRICE_AMOUNT,
    floor_ugnot: int = DEFAULT_GAS_FEE_FLOOR_UGNOT,
) -> int:
    if gas_unit <= 0:
        gas_unit = DEFAULT_GAS_PRICE_GAS
    if price_amount <= 0:
        price_amount = DEFAULT_GAS_PRICE_AMOUNT
    exact = math.ceil((gas_wanted * price_amount) / gas_unit)
    buffered = math.ceil(exact * 1.1)
    return max(floor_ugnot, buffered)


def ceil_gas_wanted(gas_used: int, factor: float = 1.3, floor_gas: int = 500_000) -> int:
    scaled = math.ceil(gas_used * factor)
    rounded = math.ceil(scaled / 1000) * 1000
    return max(floor_gas, rounded)


# ---------------------------------------------------------------------------
# Gno qeval output parser
# ---------------------------------------------------------------------------

class GnoEvalParser:
    """Recursive parser for Gno vm/qeval typed output strings."""

    def __init__(self, text: str):
        self.text = text.strip()
        self.pos = 0
        self.n = len(self.text)

    def skip_ws(self) -> None:
        while self.pos < self.n and self.text[self.pos].isspace():
            self.pos += 1

    def parse_all(self) -> list[Any]:
        results: list[Any] = []
        while True:
            self.skip_ws()
            if self.pos >= self.n:
                break
            results.append(self.parse_value())
        return results

    def parse_value(self) -> Any:
        self.skip_ws()
        if self.pos >= self.n or self.text[self.pos] != "(":
            raise OnyxError(f"Unexpected qeval token at pos {self.pos}: {self.text[self.pos:self.pos + 40]!r}")
        self.pos += 1  # consume '('
        # Empty address/string renders as '( .uverse.address)' or '( string)'
        if self.pos < self.n and self.text[self.pos] == " ":
            self._consume_until_close_paren()
            return ""
        if self.text.startswith("struct{", self.pos):
            self.pos += len("struct{")
            fields: list[Any] = []
            while True:
                self.skip_ws()
                if self.pos < self.n and self.text[self.pos] == "}":
                    self.pos += 1
                    break
                fields.append(self.parse_value())
                self.skip_ws()
                if self.pos < self.n and self.text[self.pos] == ",":
                    self.pos += 1
            self._consume_type_and_close_paren()
            return fields
        if self.text.startswith("slice[", self.pos):
            self.pos += len("slice[")
            items: list[Any] = []
            while True:
                self.skip_ws()
                if self.pos < self.n and self.text[self.pos] == "]":
                    self.pos += 1
                    break
                items.append(self.parse_value())
                self.skip_ws()
                if self.pos < self.n and self.text[self.pos] == ",":
                    self.pos += 1
            self._consume_type_and_close_paren()
            return items
        if self.pos < self.n and self.text[self.pos] == '"':
            val = self._parse_quoted_string()
            self._consume_type_and_close_paren()
            return val
        # Primitive atom: int, bool, nil, etc.
        start = self.pos
        while self.pos < self.n and not self.text[self.pos].isspace() and self.text[self.pos] != ")":
            self.pos += 1
        atom = self.text[start:self.pos]
        self._consume_type_and_close_paren()
        if atom == "true":
            return True
        if atom == "false":
            return False
        if atom == "nil":
            return None
        if re.fullmatch(r"-?\d+", atom):
            return int(atom)
        return atom

    def _parse_quoted_string(self) -> str:
        assert self.text[self.pos] == '"'
        self.pos += 1
        chars: list[str] = []
        while self.pos < self.n:
            ch = self.text[self.pos]
            self.pos += 1
            if ch == '"':
                return "".join(chars)
            if ch == "\\" and self.pos < self.n:
                esc = self.text[self.pos]
                self.pos += 1
                mapping = {"n": "\n", "r": "\r", "t": "\t", '"': '"', "\\": "\\"}
                chars.append(mapping.get(esc, esc))
            else:
                chars.append(ch)
        raise OnyxError("Unterminated string literal in qeval output")

    def _consume_type_and_close_paren(self) -> None:
        self._consume_until_close_paren()

    def _consume_until_close_paren(self) -> None:
        depth = 0
        while self.pos < self.n:
            ch = self.text[self.pos]
            self.pos += 1
            if ch == "(":
                depth += 1
            elif ch == ")":
                if depth == 0:
                    return
                depth -= 1
        raise OnyxError("Unclosed '(' in qeval output")


def decode_ledger(raw: list[Any]) -> dict[str, Any]:
    return {
        "Funded": raw[0],
        "Available": raw[1],
        "Reserved": raw[2],
        "Claimable": raw[3],
        "Paid": raw[4],
    }


def decode_bucket(raw: list[Any]) -> dict[str, Any]:
    return {
        "Earmark": raw[0],
        "Balance": decode_ledger(raw[1]),
        "Contributed": raw[2],
        "Donors": raw[3],
        "Refunded": raw[4],
        "Lapsed": raw[5],
        "Redeemable": raw[6],
    }


def decode_policy(raw: list[Any]) -> dict[str, Any]:
    return {
        "Lane": raw[0],
        "Path": raw[1],
        "Address": raw[2],
        "PeriodCap": raw[3],
        "ItemCap": raw[4],
        "CanBreachFloor": raw[5],
        "Registered": raw[6],
        "Used": raw[7],
        "PendingPeriodCap": raw[8],
        "PendingItemCap": raw[9],
        "PendingCapsETA": raw[10],
        "Frozen": raw[11],
        "PendingUnfreezeETA": raw[12],
        "Retired": raw[13],
        "Earmark": decode_bucket(raw[14]),
    }


def decode_pending_policy(raw: list[Any]) -> dict[str, Any]:
    return {
        "Lane": raw[0],
        "Path": raw[1],
        "PeriodCap": raw[2],
        "ItemCap": raw[3],
        "CanBreachFloor": raw[4],
        "ETA": raw[5],
    }


def decode_program_view(raw: list[Any]) -> dict[str, Any]:
    policies_raw = raw[25] or []
    pending_raw = raw[27] or []
    return {
        "ID": raw[0],
        "Title": raw[1],
        "Sponsor": raw[2],
        "PendingSponsor": raw[3],
        "Status": raw[4],
        "Asset": raw[5],
        "AssetSymbol": raw[6],
        "AssetDecimals": raw[7],
        "ReserveFloor": raw[8],
        "GovDelay": raw[9],
        "PendingFloor": raw[10],
        "PendingFloorETA": raw[11],
        "CurrentHeight": raw[12],
        "StartHeight": raw[13],
        "IssueEndHeight": raw[14],
        "IssueClosedHeight": raw[15],
        "IssueBlocks": raw[16],
        "PeriodBlocks": raw[17],
        "MaxHoldBlocks": raw[18],
        "CurrentPeriod": raw[19],
        "ClosedHeight": raw[20],
        "ClosedPeriod": raw[21],
        "Pruned": raw[22],
        "ActiveReservations": raw[23],
        "Balance": decode_ledger(raw[24]),
        "Policies": [decode_policy(p) for p in policies_raw],
        "General": decode_bucket(raw[26]),
        "PendingPolicies": [decode_pending_policy(pp) for pp in pending_raw],
        "UnpaidClaims": raw[28],
    }


def decode_stake_view(raw: list[Any]) -> dict[str, Any]:
    return {
        "Earmark": raw[0],
        "Contributed": raw[1],
        "ShareBps": raw[2],
        "Estimate": raw[3],
        "Redeemed": raw[4],
        "Redeemable": raw[5],
    }


def decode_donor_view(raw: list[Any]) -> dict[str, Any]:
    stakes_raw = raw[1] or []
    return {
        "Donor": raw[0],
        "Stakes": [decode_stake_view(s) for s in stakes_raw],
    }


def decode_spend_check(raw: list[Any]) -> dict[str, Any]:
    return {
        "Allowed": raw[0],
        "Amount": raw[1],
        "Available": raw[2],
        "MaxAllowed": raw[3],
        "Shortfall": raw[4],
        "BindingConstraint": raw[5],
        "ItemRoom": raw[6],
        "PeriodRoom": raw[7],
        "PoolRoom": raw[8],
        "EarmarkRoom": raw[9],
        "GeneralRoom": raw[10],
        "ElsewhereEarmarked": raw[11],
    }


# ---------------------------------------------------------------------------
# Onyx / gnokey client
# ---------------------------------------------------------------------------

@dataclass
class TxResult:
    ok: bool
    gas_wanted: int | None
    gas_used: int | None
    block_height: int | None
    tx_hash_b64: str | None
    tx_hash_hex: str | None
    return_data: str
    error: str | None
    raw_output: str


class OnyxClient:
    def __init__(
        self,
        *,
        rpc: str = DEFAULT_RPC,
        chain_id: str = DEFAULT_CHAIN_ID,
        gnoweb: str = DEFAULT_GNOWEB,
        gno_home: Path = DEFAULT_GNO_HOME,
        deployer_key: str = DEFAULT_DEPLOYER_KEY,
        dry_run: bool = False,
    ) -> None:
        self.rpc = rpc
        self.chain_id = chain_id
        self.gnoweb = gnoweb
        self.gno_home = gno_home.expanduser()
        self.secrets_dir = self.gno_home / DEFAULT_SECRETS_SUBDIR
        self.password_file = self.secrets_dir / "deployer.pass"
        self.deployer_key = deployer_key
        self.dry_run = dry_run
        self._password_cache: str | None = None
        self._gas_price_cache: tuple[int, int, str] | None = None
        self._storage_price_cache: int | None = None
        self.gnokey_bin = self._resolve_gnokey()

    @staticmethod
    def _build_env() -> dict[str, str]:
        env = dict(os.environ)
        extra = [
            str(Path.home() / ".local" / "toolchain" / "go" / "bin"),
            str(Path.home() / "go" / "bin"),
        ]
        current = env.get("PATH", "")
        parts = [p for p in extra if p not in current.split(os.pathsep)]
        if parts:
            env["PATH"] = os.pathsep.join(parts + ([current] if current else []))
        return env

    def _resolve_gnokey(self) -> str:
        env = self._build_env()
        found = shutil.which("gnokey", path=env.get("PATH"))
        return found or "gnokey"

    def load_password(self) -> str:
        if self._password_cache is not None:
            return self._password_cache
        if not self.password_file.is_file():
            raise OnyxError(f"Password file not found: {self.password_file}")
        raw = self.password_file.read_text(encoding="utf-8")
        password = raw.rstrip("\r\n")
        if not password:
            raise OnyxError(f"Password file is empty: {self.password_file}")
        self._password_cache = password
        return password

    def run_gnokey(
        self,
        args: list[str],
        *,
        stdin_text: str | None = None,
        secrets: list[str] | None = None,
        timeout: int = 120,
    ) -> tuple[int, str, str]:
        cmd = [self.gnokey_bin, *args]
        secret_list = list(secrets or [])
        if self._password_cache:
            secret_list.append(self._password_cache)
        try:
            proc = subprocess.run(
                cmd,
                input=stdin_text,
                capture_output=True,
                text=True,
                env=self._build_env(),
                timeout=timeout,
                check=False,
            )
        except FileNotFoundError as exc:
            raise OnyxError(f"gnokey binary not found ({self.gnokey_bin})") from exc
        except subprocess.TimeoutExpired as exc:
            raise OnyxError(f"gnokey command timed out after {timeout}s: {format_cmd(cmd)}") from exc
        stdout = redact_secrets(proc.stdout or "", secret_list)
        stderr = redact_secrets(proc.stderr or "", secret_list)
        return proc.returncode, stdout, stderr

    # --- Read-only RPC & ABCI queries ---

    def rpc_status(self) -> dict[str, Any]:
        url = f"{self.rpc.rstrip('/')}/status"
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except Exception as exc:
            raise OnyxError(f"Failed to query Onyx RPC /status ({url}): {exc}") from exc
        return payload.get("result", {}).get("sync_info", {})

    def latest_block_height(self) -> int:
        info = self.rpc_status()
        h = info.get("latest_block_height")
        if h is None:
            raise OnyxError(f"Unexpected /status response: {info}")
        return int(h)

    def wait_for_block(self, target_height: int, timeout_s: int = 300) -> int:
        """Poll RPC /status latest_block_height until >= target_height."""
        if self.dry_run:
            print(f"[dry-run] wait for RPC /status latest_block_height >= {target_height}")
            return target_height
        deadline = time.monotonic() + timeout_s
        backoff = 1.5
        while True:
            height = self.latest_block_height()
            if height >= target_height:
                print(f"[chain] reached block {height} (target >= {target_height})")
                return height
            remaining = target_height - height
            if time.monotonic() >= deadline:
                raise OnyxError(
                    f"Timed out waiting for block {target_height}; chain is at block {height}"
                )
            sleep_s = min(backoff, max(1.0, remaining * 1.5), 10.0)
            print(f"[wait] block {height} < target {target_height} ({remaining} remaining), polling in {sleep_s:.1f}s...")
            time.sleep(sleep_s)
            backoff = min(backoff * 1.25, 6.0)

    def list_keys(self) -> dict[str, str]:
        rc, stdout, stderr = self.run_gnokey(["list", "-home", str(self.gno_home)])
        if rc != 0:
            raise OnyxError(f"gnokey list failed: {stderr or stdout}")
        keys: dict[str, str] = {}
        pattern = re.compile(r"^\s*\d+\.\s+(\S+)\s+\([^)]+\)\s+-\s+addr:\s+(g1[a-z0-9]{38})\b")
        for line in stdout.splitlines():
            m = pattern.match(line)
            if m:
                keys[m.group(1)] = m.group(2)
        return keys

    def query_abci(self, path: str, data: str | None = None) -> str:
        args = ["query", path, "-remote", self.rpc]
        if data is not None:
            args.extend(["-data", data])
        rc, stdout, stderr = self.run_gnokey(args)
        if rc != 0:
            raise OnyxError(f"gnokey query {path} failed: {(stderr or stdout).strip()}")
        return self._extract_query_data(stdout)

    @staticmethod
    def _extract_query_data(stdout: str) -> str:
        m = re.search(r"^data:\s*(.*)$", stdout, flags=re.MULTILINE | re.DOTALL)
        if not m:
            return stdout.strip()
        tail = m.group(1)
        # Strip trailing Error log block if present
        log_idx = tail.find("\nLog:")
        if log_idx != -1:
            tail = tail[:log_idx]
        return tail.strip()

    def query_balance(self, address: str) -> int:
        try:
            raw = self.query_abci(f"bank/balances/{address}")
        except OnyxError:
            return 0
        m = re.search(r"(\d+)ugnot", raw)
        return int(m.group(1)) if m else 0

    def query_storage_price(self) -> int:
        if self._storage_price_cache is not None:
            return self._storage_price_cache
        try:
            raw = self.query_abci("params/vm:p:storage_price")
            m = re.search(r"(\d+)ugnot", raw)
            if m:
                self._storage_price_cache = int(m.group(1))
                return self._storage_price_cache
        except OnyxError:
            pass
        self._storage_price_cache = DEFAULT_STORAGE_PRICE_UGNOT
        return self._storage_price_cache

    def query_gas_price(self) -> tuple[int, int, str]:
        if self._gas_price_cache is not None:
            return self._gas_price_cache
        try:
            raw = self.query_abci("auth/gasprice")
            parsed = json.loads(raw)
            gas_unit = int(parsed.get("gas", DEFAULT_GAS_PRICE_GAS))
            price_str = str(parsed.get("price", f"{DEFAULT_GAS_PRICE_AMOUNT}ugnot"))
            m = re.fullmatch(r"(\d+)([a-zA-Z0-9/_-]+)", price_str.strip())
            if m and gas_unit > 0:
                self._gas_price_cache = (gas_unit, int(m.group(1)), m.group(2))
                return self._gas_price_cache
        except Exception:
            pass
        self._gas_price_cache = (DEFAULT_GAS_PRICE_GAS, DEFAULT_GAS_PRICE_AMOUNT, "ugnot")
        return self._gas_price_cache

    def query_pkg_meta(self, pkgpath: str) -> dict[str, Any]:
        raw = self.query_abci("vm/qpkgmeta_json", data=pkgpath)
        try:
            return json.loads(raw)
        except json.JSONDecodeError as exc:
            raise OnyxError(f"Could not decode vm/qpkgmeta_json for {pkgpath}: {raw!r}") from exc

    def query_eval(self, pkgpath: str, expr: str) -> list[Any]:
        raw = self.query_abci("vm/qeval", data=f"{pkgpath}.{expr}")
        if not raw:
            raise OnyxError(f"Empty vm/qeval response for {pkgpath}.{expr}")
        return GnoEvalParser(raw).parse_all()

    def query_render(self, pkgpath: str, suffix: str = "") -> str:
        return self.query_abci("vm/qrender", data=f"{pkgpath}:{suffix}")

    # --- Transaction building, simulation & broadcasting ---

    @staticmethod
    def parse_tx_output(rc: int, stdout: str, stderr: str) -> TxResult:
        combined = "\n".join(part for part in (stdout.strip(), stderr.strip()) if part)
        gw_m = re.search(r"GAS WANTED:\s*(\d+)", combined)
        gu_m = re.search(r"GAS USED:\s*(\d+)", combined)
        h_m = re.search(r"HEIGHT:\s*(\d+)", combined)
        hash_m = re.search(r"TX HASH:\s*(\S+)", combined)

        gas_wanted = int(gw_m.group(1)) if gw_m else None
        gas_used = int(gu_m.group(1)) if gu_m else None
        height = int(h_m.group(1)) if h_m else None
        tx_hash_b64 = hash_m.group(1) if hash_m else None
        tx_hash_hex = b64_hash_to_hex(tx_hash_b64) if tx_hash_b64 else None

        ok = (rc == 0) and ("OK!" in stdout)
        return_data = ""
        if ok:
            ok_idx = stdout.find("OK!")
            if ok_idx > 0:
                # Filter out password prompt text if any leaked to stdout
                pre = stdout[:ok_idx].strip()
                lines = [
                    ln for ln in pre.splitlines()
                    if not ln.startswith("Enter password")
                    and not ln.startswith("Enter a passphrase")
                ]
                return_data = "\n".join(lines).strip()

        error_msg: str | None = None
        if not ok:
            error_msg = OnyxClient.extract_error_message(combined)
        return TxResult(
            ok=ok,
            gas_wanted=gas_wanted,
            gas_used=gas_used,
            block_height=height,
            tx_hash_b64=tx_hash_b64,
            tx_hash_hex=tx_hash_hex,
            return_data=return_data,
            error=error_msg,
            raw_output=combined,
        )

    @staticmethod
    def extract_error_message(output: str) -> str:
        # Look for Gno VM panic message first
        for pattern in (
            r"panic:\s*([^\n]+)",
            r"Data:\s*([^\n]+)",
            r"Log:\s*([^\n]+)",
            r"Error:\s*([^\n]+)",
        ):
            m = re.search(pattern, output)
            if m:
                candidate = m.group(1).strip()
                if candidate and candidate != "--= Error =--":
                    return candidate
        lines = [ln.strip() for ln in output.splitlines() if ln.strip()]
        return lines[-1] if lines else "unknown gnokey error"

    def build_addpkg_cmd(
        self,
        *,
        pkgdir: str,
        pkgpath: str,
        gas_wanted: int,
        gas_fee_ugnot: int,
        max_deposit_ugnot: int,
        simulate: str,
    ) -> list[str]:
        return [
            "maketx", "addpkg",
            "-home", str(self.gno_home),
            "-remote", self.rpc,
            "-chainid", self.chain_id,
            "-pkgdir", pkgdir,
            "-pkgpath", pkgpath,
            "-gas-wanted", str(gas_wanted),
            "-gas-fee", f"{gas_fee_ugnot}ugnot",
            "-max-deposit", f"{max_deposit_ugnot}ugnot",
            "-simulate", simulate,
            "-insecure-password-stdin",
            self.deployer_key,
        ]

    def build_call_cmd(
        self,
        *,
        signer_key: str,
        pkgpath: str,
        func: str,
        call_args: list[str],
        gas_wanted: int,
        gas_fee_ugnot: int,
        simulate: str,
        send: str | None = None,
    ) -> list[str]:
        cmd = [
            "maketx", "call",
            "-home", str(self.gno_home),
            "-remote", self.rpc,
            "-chainid", self.chain_id,
            "-pkgpath", pkgpath,
            "-func", func,
        ]
        for a in call_args:
            cmd.extend(["-args", str(a)])
        if send:
            cmd.extend(["-send", send])
        cmd.extend([
            "-gas-wanted", str(gas_wanted),
            "-gas-fee", f"{gas_fee_ugnot}ugnot",
            "-simulate", simulate,
            "-insecure-password-stdin",
            signer_key,
        ])
        return cmd

    def build_send_cmd(
        self,
        *,
        to_addr: str,
        amount_ugnot: int,
        gas_wanted: int,
        gas_fee_ugnot: int,
        simulate: str = "test",
    ) -> list[str]:
        return [
            "maketx", "send",
            "-home", str(self.gno_home),
            "-remote", self.rpc,
            "-chainid", self.chain_id,
            "-to", to_addr,
            "-send", f"{amount_ugnot}ugnot",
            "-gas-wanted", str(gas_wanted),
            "-gas-fee", f"{gas_fee_ugnot}ugnot",
            "-simulate", simulate,
            "-insecure-password-stdin",
            self.deployer_key,
        ]

    def simulate_and_broadcast_addpkg(
        self,
        *,
        pkgdir: str,
        pkgpath: str,
        max_deposit_ugnot: int,
    ) -> TxResult:
        gas_unit, price_amt, _ = self.query_gas_price()
        sim_fee = compute_gas_fee(SIM_ADDPKG_GAS_WANTED, gas_unit, price_amt)
        sim_args = self.build_addpkg_cmd(
            pkgdir=pkgdir,
            pkgpath=pkgpath,
            gas_wanted=SIM_ADDPKG_GAS_WANTED,
            gas_fee_ugnot=sim_fee,
            max_deposit_ugnot=max_deposit_ugnot,
            simulate="only",
        )
        if self.dry_run:
            print(f"  [simulate]  {format_cmd(['gnokey', *sim_args])}")
            est_gw = 80_000_000 if "treasury" in pkgpath else 45_000_000
            est_fee = compute_gas_fee(est_gw, gas_unit, price_amt)
            bcast_args = self.build_addpkg_cmd(
                pkgdir=pkgdir,
                pkgpath=pkgpath,
                gas_wanted=est_gw,
                gas_fee_ugnot=est_fee,
                max_deposit_ugnot=max_deposit_ugnot,
                simulate="test",
            )
            print(f"  [broadcast] {format_cmd(['gnokey', *bcast_args])}")
            return TxResult(True, est_gw, None, None, None, None, "", None, "")

        password = self.load_password()
        print(f"  [simulate] {pkgpath} ...")
        rc, out, err = self.run_gnokey(sim_args, stdin_text=f"{password}\n", timeout=180)
        sim_res = self.parse_tx_output(rc, out, err)
        if sim_res.gas_used is None:
            raise OnyxError(
                f"Simulation failed for addpkg {pkgpath} (no GAS USED reported): {sim_res.error}\n{sim_res.raw_output}"
            )
        if not sim_res.ok and "out of gas" not in (sim_res.raw_output or "").lower():
            raise OnyxError(f"Simulation rejected addpkg {pkgpath}: {sim_res.error}\n{sim_res.raw_output}")

        gas_wanted = ceil_gas_wanted(sim_res.gas_used, factor=1.3, floor_gas=2_000_000)
        gas_fee = compute_gas_fee(gas_wanted, gas_unit, price_amt)
        print(
            f"  [broadcast] {pkgpath} (sim gas_used={sim_res.gas_used:,} -> "
            f"gas_wanted={gas_wanted:,}, gas_fee={gas_fee:,}ugnot, max_deposit={max_deposit_ugnot:,}ugnot)"
        )
        bcast_args = self.build_addpkg_cmd(
            pkgdir=pkgdir,
            pkgpath=pkgpath,
            gas_wanted=gas_wanted,
            gas_fee_ugnot=gas_fee,
            max_deposit_ugnot=max_deposit_ugnot,
            simulate="test",
        )
        rc, out, err = self.run_gnokey(bcast_args, stdin_text=f"{password}\n", timeout=240)
        res = self.parse_tx_output(rc, out, err)
        if not res.ok:
            raise OnyxError(f"Broadcast failed for addpkg {pkgpath}: {res.error}\n{res.raw_output}")
        return res

    def simulate_only_call(
        self,
        *,
        signer_key: str,
        pkgpath: str,
        func: str,
        call_args: list[str],
        send: str | None = None,
    ) -> TxResult:
        gas_unit, price_amt, _ = self.query_gas_price()
        sim_fee = compute_gas_fee(SIM_CALL_GAS_WANTED, gas_unit, price_amt)
        sim_args = self.build_call_cmd(
            signer_key=signer_key,
            pkgpath=pkgpath,
            func=func,
            call_args=call_args,
            gas_wanted=SIM_CALL_GAS_WANTED,
            gas_fee_ugnot=sim_fee,
            simulate="only",
            send=send,
        )
        if self.dry_run:
            print(f"  [simulate-only] {format_cmd(['gnokey', *sim_args])}")
            return TxResult(False, SIM_CALL_GAS_WANTED, None, None, None, None, "", "<dry-run expected error>", "")

        password = self.load_password()
        rc, out, err = self.run_gnokey(sim_args, stdin_text=f"{password}\n", timeout=120)
        return self.parse_tx_output(rc, out, err)

    def simulate_and_broadcast_call(
        self,
        *,
        signer_key: str,
        pkgpath: str,
        func: str,
        call_args: list[str],
        send: str | None = None,
    ) -> TxResult:
        gas_unit, price_amt, _ = self.query_gas_price()
        sim_fee = compute_gas_fee(SIM_CALL_GAS_WANTED, gas_unit, price_amt)
        sim_args = self.build_call_cmd(
            signer_key=signer_key,
            pkgpath=pkgpath,
            func=func,
            call_args=call_args,
            gas_wanted=SIM_CALL_GAS_WANTED,
            gas_fee_ugnot=sim_fee,
            simulate="only",
            send=send,
        )
        if self.dry_run:
            print(f"  [simulate]  {format_cmd(['gnokey', *sim_args])}")
            est_gw = 10_000_000
            est_fee = compute_gas_fee(est_gw, gas_unit, price_amt)
            bcast_args = self.build_call_cmd(
                signer_key=signer_key,
                pkgpath=pkgpath,
                func=func,
                call_args=call_args,
                gas_wanted=est_gw,
                gas_fee_ugnot=est_fee,
                simulate="test",
                send=send,
            )
            print(f"  [broadcast] {format_cmd(['gnokey', *bcast_args])}")
            return TxResult(True, est_gw, None, None, None, None, "", None, "")

        password = self.load_password()
        rc, out, err = self.run_gnokey(sim_args, stdin_text=f"{password}\n", timeout=120)
        sim_res = self.parse_tx_output(rc, out, err)
        if not sim_res.ok or sim_res.gas_used is None:
            raise OnyxError(
                f"Simulation failed for {pkgpath}.{func} ({signer_key}): {sim_res.error}\n{sim_res.raw_output}"
            )
        gas_wanted = ceil_gas_wanted(sim_res.gas_used, factor=1.3, floor_gas=500_000)
        gas_fee = compute_gas_fee(gas_wanted, gas_unit, price_amt)
        bcast_args = self.build_call_cmd(
            signer_key=signer_key,
            pkgpath=pkgpath,
            func=func,
            call_args=call_args,
            gas_wanted=gas_wanted,
            gas_fee_ugnot=gas_fee,
            simulate="test",
            send=send,
        )
        rc, out, err = self.run_gnokey(bcast_args, stdin_text=f"{password}\n", timeout=180)
        res = self.parse_tx_output(rc, out, err)
        if not res.ok:
            raise OnyxError(
                f"Broadcast failed for {pkgpath}.{func} ({signer_key}): {res.error}\n{res.raw_output}"
            )
        return res


# ---------------------------------------------------------------------------
# Evidence store (atomic persistence & resume)
# ---------------------------------------------------------------------------

class EvidenceStore:
    def __init__(self, path: Path, *, rpc: str, chain_id: str, gnoweb: str, dry_run: bool = False) -> None:
        self.path = path
        self.dry_run = dry_run
        self.data: dict[str, Any] = self._load_or_init(rpc=rpc, chain_id=chain_id, gnoweb=gnoweb)

    def _load_or_init(self, *, rpc: str, chain_id: str, gnoweb: str) -> dict[str, Any]:
        if self.path.is_file():
            try:
                loaded = json.loads(self.path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    loaded.setdefault("packages", {})
                    loaded.setdefault("accounts", {})
                    loaded.setdefault("programs", {})
                    loaded.setdefault("steps", [])
                    loaded.setdefault("assertions", {})
                    loaded.setdefault("urls", {})
                    return loaded
            except Exception as exc:
                raise OnyxError(f"Failed to parse existing evidence file {self.path}: {exc}") from exc
        return {
            "schema_version": 1,
            "release": 5,
            "chain_id": chain_id,
            "rpc": rpc,
            "gnoweb": gnoweb,
            "updated_at": utc_now_iso(),
            "packages": {},
            "accounts": {},
            "programs": {},
            "steps": [],
            "assertions": {},
            "urls": {},
        }

    def save(self) -> None:
        if self.dry_run:
            return
        self.data["updated_at"] = utc_now_iso()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(self.path.suffix + ".tmp")
        tmp.write_text(json.dumps(self.data, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, self.path)

    def find_completed_step(self, step_id: str, pkgpath: str) -> dict[str, Any] | None:
        for entry in reversed(self.data.get("steps", [])):
            if (
                entry.get("id") == step_id
                and entry.get("pkgpath") == pkgpath
                and entry.get("status") in ("ok", "expected_error")
            ):
                return entry
        return None

    def record_step(self, entry: dict[str, Any]) -> None:
        steps: list[dict[str, Any]] = self.data.setdefault("steps", [])
        # Replace an earlier failed attempt with the same id, or append
        for i, existing in enumerate(steps):
            if existing.get("id") == entry.get("id") and existing.get("pkgpath") == entry.get("pkgpath"):
                steps[i] = entry
                self.save()
                return
        steps.append(entry)
        self.save()


# ---------------------------------------------------------------------------
# Subcommand: accounts
# ---------------------------------------------------------------------------

def target_ugnot_for_account(spec: AccountSpec, default_gnot: float, high_gnot: float) -> int:
    if spec.role in ("sponsor", "donor"):
        return int(round(high_gnot * UGNOT_PER_GNOT))
    return int(round(default_gnot * UGNOT_PER_GNOT))


def cmd_accounts(client: OnyxClient, args: argparse.Namespace) -> int:
    existing = client.list_keys()
    deployer_addr = existing.get(client.deployer_key, DEFAULT_DEPLOYER_ADDR)
    gas_unit, price_amt, _ = client.query_gas_price()
    send_fee = compute_gas_fee(SEND_GAS_WANTED, gas_unit, price_amt)

    print(f"=== Accounts ({'DRY RUN' if client.dry_run else 'LIVE'}) ===")
    print(f"Keybase home : {client.gno_home}")
    print(f"Secrets dir  : {client.secrets_dir}")
    print(f"Deployer key : {client.deployer_key} ({deployer_addr})")
    if not client.dry_run:
        deployer_bal = client.query_balance(deployer_addr)
        print(f"Deployer bal : {format_gnot(deployer_bal)}")

    created_count = 0
    funded_count = 0

    # Phase 1: Create missing showcase keys
    for spec in SHOWCASE_ACCOUNTS:
        if spec.key in existing:
            print(f"[key]  {spec.key:<22} exists ({existing[spec.key]}) — skip creation")
            continue

        mnemonic_path = client.secrets_dir / f"{spec.key}.mnemonic"
        gen_cmd = ["gnokey", "generate", "-home", str(client.gno_home)]
        add_cmd = [
            "gnokey", "add",
            "-home", str(client.gno_home),
            "--recover",
            "--insecure-password-stdin",
            spec.key,
        ]
        if client.dry_run:
            print(f"[key]  {spec.key:<22} would create:")
            print(f"  {format_cmd(gen_cmd)}  # -> save mode 600 to {mnemonic_path}")
            print(f"  {format_cmd(add_cmd)}  # stdin: <mnemonic>, <pass>, <pass>")
            continue

        # Ensure secrets directory exists with mode 0700
        client.secrets_dir.mkdir(parents=True, exist_ok=True)
        os.chmod(client.secrets_dir, stat.S_IRWXU)

        password = client.load_password()
        rc, out, err = client.run_gnokey(["generate", "-home", str(client.gno_home)])
        if rc != 0:
            raise OnyxError(f"gnokey generate failed for {spec.key}: {err or out}")
        mnemonic = " ".join(out.strip().split())
        if len(mnemonic.split()) < 12:
            raise OnyxError(f"Unexpected mnemonic word count from gnokey generate for {spec.key}")

        # Write mnemonic with mode 0600 (never log it)
        fd = os.open(str(mnemonic_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(mnemonic + "\n")
        finally:
            os.chmod(mnemonic_path, 0o600)

        stdin_payload = f"{mnemonic}\n{password}\n{password}\n"
        rc, out, err = client.run_gnokey(
            ["add", "-home", str(client.gno_home), "--recover", "--insecure-password-stdin", spec.key],
            stdin_text=stdin_payload,
            secrets=[mnemonic, password],
        )
        if rc != 0:
            raise OnyxError(f"gnokey add --recover failed for {spec.key}: {err or out}")
        created_count += 1
        existing = client.list_keys()
        addr = existing.get(spec.key, "<unknown>")
        print(f"[key]  {spec.key:<22} created ({addr}), mnemonic saved to {mnemonic_path} (0600)")

    # Phase 2: Top up accounts below target
    if getattr(args, "skip_fund", False):
        print("[fund] --skip-fund set; skipping funding.")
        return 0

    for spec in SHOWCASE_ACCOUNTS:
        target = target_ugnot_for_account(spec, args.default_gnot, args.high_gnot)
        addr = existing.get(spec.key)
        if addr:
            current_bal = client.query_balance(addr)
        else:
            current_bal = 0
            addr = f"<addr:{spec.key}>"

        if current_bal >= target:
            print(f"[fund] {spec.key:<22} balance {current_bal:>10,} >= target {target:>10,} ugnot — ok")
            continue

        top_up = target - current_bal
        send_args = client.build_send_cmd(
            to_addr=addr,
            amount_ugnot=top_up,
            gas_wanted=SEND_GAS_WANTED,
            gas_fee_ugnot=send_fee,
        )
        if client.dry_run:
            print(f"[fund] {spec.key:<22} needs +{top_up:,} ugnot (have {current_bal:,}, target {target:,}):")
            print(f"  {format_cmd(['gnokey', *send_args])}")
            continue

        password = client.load_password()
        print(f"[fund] {spec.key:<22} sending +{top_up:,} ugnot to {addr} ...")
        rc, out, err = client.run_gnokey(send_args, stdin_text=f"{password}\n", timeout=120)
        res = client.parse_tx_output(rc, out, err)
        if not res.ok:
            raise OnyxError(f"Funding {spec.key} ({addr}) failed: {res.error}\n{res.raw_output}")
        funded_count += 1
        print(f"       OK height={res.block_height} tx={res.tx_hash_hex}")

    print(f"Accounts done (created={created_count}, funded={funded_count}).")
    return 0


# ---------------------------------------------------------------------------
# Subcommand: deploy
# ---------------------------------------------------------------------------

def wait_for_pkg_live(client: OnyxClient, pkgpath: str, timeout_s: int) -> dict[str, Any]:
    """Poll vm/qpkgmeta_json with backoff until status == 'live' (or abort on 'refused')."""
    if client.dry_run:
        print(f"  [wait]      gnokey query vm/qpkgmeta_json -data {shlex.quote(pkgpath)} -remote {shlex.quote(client.rpc)}")
        print(f"              (poll with backoff until status == 'live'; GPAS: {GPAS_URL})")
        return {"path": pkgpath, "status": "live"}

    start = time.monotonic()
    delay = 3.0
    while True:
        meta = client.query_pkg_meta(pkgpath)
        status = str(meta.get("status", "unknown")).lower()
        elapsed = int(time.monotonic() - start)
        if status == "live":
            print(f"  [live] {pkgpath} is LIVE (height={meta.get('height')}, elapsed={elapsed}s)")
            return meta
        if status == "refused":
            raise OnyxError(
                f"Package REFUSED by GPAS/GPAO: {pkgpath}\n"
                f"Metadata: {json.dumps(meta)}\n"
                f"Inspect at: {GPAS_URL}"
            )
        if timeout_s > 0 and elapsed >= timeout_s:
            raise OnyxError(
                f"Timed out after {elapsed}s waiting for {pkgpath} to become live (last status={status}).\n"
                f"Check GPAS: {GPAS_URL}"
            )
        print(
            f"  [wait] {pkgpath} status={status} (elapsed {elapsed}s) — "
            f"GPAS: {GPAS_URL} — retrying in {delay:.0f}s..."
        )
        time.sleep(delay)
        delay = min(delay * 1.5, 30.0)


def cmd_deploy(client: OnyxClient, args: argparse.Namespace) -> int:
    include_examples = not getattr(args, "skip_examples", False)
    paths = load_package_paths(include_examples=include_examples)
    storage_price = client.query_storage_price()
    gas_unit, price_amt, denom = client.query_gas_price()
    evidence = EvidenceStore(
        Path(args.evidence),
        rpc=client.rpc,
        chain_id=client.chain_id,
        gnoweb=client.gnoweb,
        dry_run=client.dry_run,
    )

    print(f"=== Deploy Release 5 ({'DRY RUN' if client.dry_run else 'LIVE'}) ===")
    print(f"RPC           : {client.rpc} (chain={client.chain_id})")
    print(f"Storage price : {storage_price} ugnot/byte")
    print(f"Gas price     : {price_amt}{denom} / {gas_unit} gas")
    print(f"Deployer key  : {client.deployer_key}")
    print(f"GPAS console  : {GPAS_URL}")

    for spec in PACKAGE_ORDER:
        if spec.is_example and not include_examples:
            continue
        pkgpath = paths[spec.name]
        pkg_dir = REPO_ROOT / spec.rel_dir
        pkg_bytes = package_source_bytes(pkg_dir)
        max_deposit = compute_max_deposit(pkg_bytes, storage_price, multiplier=args.deposit_multiplier)

        meta = client.query_pkg_meta(pkgpath)
        status = str(meta.get("status", "absent")).lower()
        print(f"\n[{spec.name}] {pkgpath}")
        print(f"  dir={spec.rel_dir}  source={pkg_bytes:,}B  max_deposit={max_deposit:,}ugnot  current_status={status}")

        if status == "live":
            print(f"  [skip] already live at height {meta.get('height')}")
            evidence.data["packages"][spec.name] = {
                "dir": spec.rel_dir,
                "path": pkgpath,
                "status": "live",
                "height": meta.get("height"),
                "creator": meta.get("creator"),
                "max_deposit": meta.get("max_deposit"),
                "gnoweb_source": gnoweb_url(client.gnoweb, pkgpath) + "$source",
            }
            evidence.save()
            continue

        if status == "refused":
            raise OnyxError(
                f"Package {pkgpath} is already REFUSED on Onyx.\n"
                f"Metadata: {json.dumps(meta)}\nGPAS: {GPAS_URL}"
            )

        tx_res: TxResult | None = None
        if status == "absent":
            tx_res = client.simulate_and_broadcast_addpkg(
                pkgdir=str(pkg_dir),
                pkgpath=pkgpath,
                max_deposit_ugnot=max_deposit,
            )
            if not client.dry_run:
                print(
                    f"  [sent] height={tx_res.block_height} gas_used={tx_res.gas_used} "
                    f"tx={tx_res.tx_hash_hex}"
                )
        else:
            print(f"  [pending] package already submitted (status={status}); waiting for activation...")

        live_meta = wait_for_pkg_live(client, pkgpath, timeout_s=args.activation_timeout)
        if not client.dry_run:
            rec: dict[str, Any] = {
                "dir": spec.rel_dir,
                "path": pkgpath,
                "status": "live",
                "height": live_meta.get("height") or (tx_res.block_height if tx_res else None),
                "creator": live_meta.get("creator"),
                "max_deposit": live_meta.get("max_deposit") or f"{max_deposit}ugnot",
                "gnoweb_source": gnoweb_url(client.gnoweb, pkgpath) + "$source",
            }
            if tx_res and tx_res.tx_hash_hex:
                rec["tx_hash"] = tx_res.tx_hash_hex
                rec["tx_url"] = tx_rpc_url(client.rpc, tx_res.tx_hash_hex)
                rec["gas_wanted"] = tx_res.gas_wanted
                rec["gas_used"] = tx_res.gas_used
            evidence.data["packages"][spec.name] = rec
            evidence.save()

    print("\nDeploy sequence complete.")
    return 0


# ---------------------------------------------------------------------------
# Subcommand: showcase
# ---------------------------------------------------------------------------

def parse_first_int_return(return_data: str) -> int | None:
    m = re.search(r"\((\d+)\s+int64\)", return_data)
    return int(m.group(1)) if m else None


class ShowcaseRunner:
    def __init__(
        self,
        client: OnyxClient,
        evidence: EvidenceStore,
        paths: dict[str, str],
        addrs: dict[str, str],
    ) -> None:
        self.client = client
        self.evidence = evidence
        self.paths = paths
        self.addrs = addrs
        self.key_for_role = {spec.role: spec.key for spec in SHOWCASE_ACCOUNTS}

    def run_tx(
        self,
        *,
        step_id: str,
        program_tag: str,
        module: str,
        func: str,
        role: str,
        call_args: list[str],
        send: str | None = None,
    ) -> dict[str, Any]:
        pkgpath = self.paths[module]
        existing = self.evidence.find_completed_step(step_id, pkgpath)
        if existing is not None:
            print(f"[resume] {step_id} already succeeded (height={existing.get('block_height')}, tx={existing.get('tx_hash')})")
            return existing

        signer_key = self.key_for_role[role]
        signer_addr = self.addrs[role]
        print(f"\n[step] {step_id}: {role} ({signer_key}) -> {module}.{func}({', '.join(call_args)})" + (f" [send={send}]" if send else ""))
        res = self.client.simulate_and_broadcast_call(
            signer_key=signer_key,
            pkgpath=pkgpath,
            func=func,
            call_args=call_args,
            send=send,
        )
        entry = {
            "id": step_id,
            "program": program_tag,
            "module": module,
            "pkgpath": pkgpath,
            "function": func,
            "signer_role": role,
            "signer_key": signer_key,
            "signer_address": signer_addr,
            "args": call_args,
            "send": send,
            "simulated": False,
            "status": "ok" if res.ok else "error",
            "tx_hash": res.tx_hash_hex,
            "tx_hash_base64": res.tx_hash_b64,
            "tx_url": tx_rpc_url(self.client.rpc, res.tx_hash_hex) if res.tx_hash_hex else None,
            "block_height": res.block_height,
            "gas_wanted": res.gas_wanted,
            "gas_used": res.gas_used,
            "return_data": res.return_data,
            "error": res.error,
            "timestamp": utc_now_iso(),
        }
        self.evidence.record_step(entry)
        if not self.client.dry_run:
            print(f"       OK height={res.block_height} gas_used={res.gas_used} ret={res.return_data!r} tx={res.tx_hash_hex}")
        return entry

    def run_expected_sim_error(
        self,
        *,
        step_id: str,
        program_tag: str,
        module: str,
        func: str,
        role: str,
        call_args: list[str],
        expected_error: str,
        send: str | None = None,
    ) -> dict[str, Any]:
        pkgpath = self.paths[module]
        existing = self.evidence.find_completed_step(step_id, pkgpath)
        if existing is not None:
            print(f"[resume] {step_id} already recorded expected error ({existing.get('error')})")
            return existing

        signer_key = self.key_for_role[role]
        signer_addr = self.addrs[role]
        print(
            f"\n[sim-error] {step_id}: {role} ({signer_key}) -> {module}.{func}({', '.join(call_args)}) "
            f"[expect: {expected_error!r}]"
        )
        res = self.client.simulate_only_call(
            signer_key=signer_key,
            pkgpath=pkgpath,
            func=func,
            call_args=call_args,
            send=send,
        )
        if not self.client.dry_run:
            if res.ok:
                raise OnyxError(
                    f"Expected simulation error {expected_error!r} for {step_id}, but call SUCCEEDED!"
                )
            if expected_error not in (res.raw_output or ""):
                raise OnyxError(
                    f"Simulation for {step_id} failed with unexpected error.\n"
                    f"Expected substring: {expected_error!r}\n"
                    f"Actual error: {res.error!r}\n{res.raw_output}"
                )
            height = self.client.latest_block_height()
            print(f"       EXPECTED ERROR matched at block {height}: {res.error}")
        else:
            height = None

        entry = {
            "id": step_id,
            "program": program_tag,
            "module": module,
            "pkgpath": pkgpath,
            "function": func,
            "signer_role": role,
            "signer_key": signer_key,
            "signer_address": signer_addr,
            "args": call_args,
            "send": send,
            "simulated": True,
            "status": "expected_error",
            "expected_error": expected_error,
            "tx_hash": None,
            "tx_hash_base64": None,
            "tx_url": None,
            "block_height": height,
            "gas_wanted": res.gas_wanted,
            "gas_used": res.gas_used,
            "return_data": "",
            "error": res.error or expected_error,
            "timestamp": utc_now_iso(),
        }
        self.evidence.record_step(entry)
        return entry

    def resolve_program_id(self, program_tag: str, create_entry: dict[str, Any], dry_default: int) -> int:
        if self.client.dry_run:
            return dry_default
        prog_info = self.evidence.data.get("programs", {}).get(program_tag, {})
        stored = prog_info.get("id")
        if (
            isinstance(stored, int)
            and stored > 0
            and prog_info.get("pkgpath") == self.paths["treasury"]
        ):
            return stored
        parsed = parse_first_int_return(create_entry.get("return_data", ""))
        if parsed is not None:
            return parsed
        # Fallback: query LatestProgramID() on-chain
        vals = self.client.query_eval(self.paths["treasury"], "LatestProgramID()")
        if vals and isinstance(vals[0], int) and vals[0] > 0:
            return vals[0]
        raise OnyxError(f"Could not determine program ID for {program_tag}")

    def agent_decision(
        self,
        *,
        step_id: str,
        program_id: int,
        item: int,
        recipient_role: str,
        amount: int,
        memo: str,
        reason: str,
    ) -> str:
        """Writes the agent's decision record for one proposal and returns its proof digest.

        The record states what the agent read on-chain before proposing. Its text and nonce are kept in
        the evidence file, so anyone can recompute the committed evidence with verify_evidence.
        """
        records: dict[str, Any] = self.evidence.data.setdefault("agent_records", {})
        existing = records.get(step_id)
        if existing:
            return existing["proof_digest"]
        if self.client.dry_run:
            check: dict[str, Any] = {}
        else:
            check = decode_spend_check(
                self.client.query_eval(
                    self.paths["treasury"], f'CheckSpend({program_id}, "{AGENT_LANE}", {amount})'
                )[0]
            )
        record = {
            "kind": "earmarked-agent-decision/v1",
            "agent": self.addrs["agent"],
            "fund": program_id,
            "team": AGENT_LANE,
            "request": {"recipient": self.addrs[recipient_role], "amount": str(amount), "memo": memo},
            "checked": {
                "check_spend": {
                    "allowed": check.get("Allowed"),
                    "max_allowed": check.get("MaxAllowed"),
                    "binding_limit": check.get("BindingConstraint"),
                },
                "item_cap": AGENT_ITEM_CAP,
                "period_cap": AGENT_PERIOD_CAP,
                "guardian_window_blocks": AGENT_CHALLENGE_BLOCKS,
            },
            "reason": reason,
        }
        content = json.dumps(record, indent=2, sort_keys=True) + "\n"
        nonce = secrets.token_hex(32)
        digest = content_proof_digest(content, nonce)
        records[step_id] = {
            "fund": program_id,
            "team": AGENT_LANE,
            "item": item,
            "content": content,
            "nonce": nonce,
            "proof_digest": digest,
            "commitment": evidence_commitment(program_id, AGENT_LANE, item, digest),
        }
        self.evidence.save()
        return digest

    def run_agent_lane(self, id_b: int, tag: str = "program_b", hold: str = "150000") -> None:
        """An AI agent with its own key spends from the "agent" earmark like a company card.

        The chain enforces the caps, a guardian can veto inside the challenge window, and any
        account can settle a proposal after the window ends.
        """
        sid = str(id_b)

        # a. A proposal inside every limit. A keeper settles it after the window; the payee withdraws.
        settled_memo = "Onyx RPC credits for the treasury monitor"
        settled_proof = self.agent_decision(
            step_id=f"{tag}.agent.propose_1",
            program_id=id_b,
            item=1,
            recipient_role="payee2",
            amount=40_000,
            memo=settled_memo,
            reason="Monthly RPC credits keep the fund monitor online. CheckSpend allows it and it is under the item cap.",
        )
        propose_1 = self.run_tx(
            step_id=f"{tag}.agent.propose_1",
            program_tag=tag,
            module="optimistic",
            func="Propose",
            role="agent",
            call_args=[sid, AGENT_LANE, self.addrs["payee2"], "40000", hold, settled_proof, settled_memo],
        )

        # b. An agent that ignores its own check (or is compromised) is still stopped by the chain.
        self.run_expected_sim_error(
            step_id=f"{tag}.agent.sim_over_item_cap",
            program_tag=tag,
            module="optimistic",
            func="Propose",
            role="agent",
            call_args=[
                sid, AGENT_LANE, self.addrs["payee1"], "80000", hold,
                proof_digest(tag, "agent-overspend", 0), "Laptop for the agent operator",
            ],
            expected_error="item cap exceeded",
        )

        # c. A proposal that a guardian vetoes inside the challenge window.
        vetoed_memo = "Vendor prepayment, invoice to follow"
        vetoed_proof = self.agent_decision(
            step_id=f"{tag}.agent.propose_2",
            program_id=id_b,
            item=2,
            recipient_role="payee1",
            amount=45_000,
            memo=vetoed_memo,
            reason="The vendor asked for prepayment. CheckSpend allows it, but there is no invoice yet.",
        )
        self.run_tx(
            step_id=f"{tag}.agent.propose_2",
            program_tag=tag,
            module="optimistic",
            func="Propose",
            role="agent",
            call_args=[sid, AGENT_LANE, self.addrs["payee1"], "45000", hold, vetoed_proof, vetoed_memo],
        )
        self.run_tx(
            step_id=f"{tag}.agent.veto_2_guardian1",
            program_tag=tag,
            module="optimistic",
            func="Veto",
            role="guardian1",
            call_args=[sid, AGENT_LANE, "2", "No invoice yet. Resubmit with the invoice."],
        )

        # d. After proposal 1's window ends, a keeper settles it and the payee withdraws.
        if self.evidence.find_completed_step(f"{tag}.agent.settle_1_keeper", self.paths["optimistic"]) is None:
            height = propose_1.get("block_height")
            if height:
                self.client.wait_for_block(int(height) + AGENT_CHALLENGE_BLOCKS + 1)
            elif self.client.dry_run:
                print(f"  [wait]      poll RPC /status latest_block_height >= <propose height + {AGENT_CHALLENGE_BLOCKS + 1}>")
        self.run_tx(
            step_id=f"{tag}.agent.settle_1_keeper",
            program_tag=tag,
            module="optimistic",
            func="Settle",
            role="keeper",
            call_args=[sid, AGENT_LANE, "1"],
        )
        self.run_tx(
            step_id=f"{tag}.agent.withdraw_1_payee2",
            program_tag=tag,
            module="treasury",
            func="Withdraw",
            role="payee2",
            call_args=[sid, AGENT_LANE, "1"],
        )

        # e. A proposal left open. Once its window ends, settling it is a duty any keeper can pick up.
        open_memo = "Testnet faucet refill for the builder workshop"
        open_proof = self.agent_decision(
            step_id=f"{tag}.agent.propose_3",
            program_id=id_b,
            item=3,
            recipient_role="payee1",
            amount=30_000,
            memo=open_memo,
            reason="The workshop faucet is empty. CheckSpend allows it and the period still has room.",
        )
        self.run_tx(
            step_id=f"{tag}.agent.propose_3",
            program_tag=tag,
            module="optimistic",
            func="Propose",
            role="agent",
            call_args=[sid, AGENT_LANE, self.addrs["payee1"], "30000", hold, open_proof, open_memo],
        )

    def run_program_a(self) -> int:
        print("\n============================================================")
        print("Program A: Settled Release 5 Story")
        print("============================================================")
        reviewers_csv = ",".join(self.addrs[r] for r in ("reviewer1", "reviewer2", "reviewer3"))

        # 1. CreateProgram: reserve floor 100,000, govDelay 5, short demo periods
        create_entry = self.run_tx(
            step_id="program_a.create",
            program_tag="program_a",
            module="treasury",
            func="CreateProgram",
            role="sponsor",
            call_args=[
                "Release 5 Settled Earmark Showcase",
                "",          # asset -> ugnot
                "100000",    # reserveFloor
                "2000",      # periodBlocks (~66 min on Onyx, prevents mid-demo rollover)
                "10000",     # issueBlocks
                "1000",      # maxHold
                "5",         # govDelay
            ],
        )
        id_a = self.resolve_program_id("program_a", create_entry, dry_default=1)
        self.evidence.data["programs"]["program_a"] = {
            **self.evidence.data["programs"].get("program_a", {}),
            "id": id_a,
            "pkgpath": self.paths["treasury"],
            "title": "Release 5 Settled Earmark Showcase",
            "status_goal": "closed",
        }
        self.evidence.save()
        sid = str(id_a)

        # 2. AddPolicy (4 lanes)
        # Note: maintenance itemCap=750,000 >= 700,000 so the 700,000 simulate check hits
        # earmarked_elsewhere ("funds are earmarked for another lane") rather than item_cap!
        for lane, module, pcap, icap, breach in (
            ("maintenance", "maintenance", "900000", "750000", "false"),
            ("reimbursements", "reimbursements", "500000", "350000", "false"),
            ("operations", "escalation", "500000", "250000", "false"),
            ("emergency", "optimistic", "400000", "250000", "true"),
        ):
            self.run_tx(
                step_id=f"program_a.add_policy.{lane}",
                program_tag="program_a",
                module="treasury",
                func="AddPolicy",
                role="sponsor",
                call_args=[sid, lane, self.paths[module], pcap, icap, breach],
            )

        # 3. Configure each policy realm
        self.run_tx(
            step_id="program_a.configure.maintenance",
            program_tag="program_a",
            module="maintenance",
            func="Configure",
            role="sponsor",
            call_args=[sid, "maintenance", self.addrs["coordinator"], reviewers_csv, "2"],
        )
        self.run_tx(
            step_id="program_a.configure.reimbursements",
            program_tag="program_a",
            module="reimbursements",
            func="Configure",
            role="sponsor",
            call_args=[sid, "reimbursements", self.addrs["clerk"], self.addrs["finance"]],
        )
        self.run_tx(
            step_id="program_a.configure.operations",
            program_tag="program_a",
            module="escalation",
            func="Configure",
            role="sponsor",
            call_args=[
                sid, "operations",
                self.addrs["requester"], self.addrs["petty"], self.addrs["finance"],
                reviewers_csv, "2", "20000", "100000",
            ],
        )
        self.run_tx(
            step_id="program_a.configure.emergency",
            program_tag="program_a",
            module="optimistic",
            func="Configure",
            role="sponsor",
            call_args=[
                sid, "emergency",
                self.addrs["proposer"], self.addrs["guardian1"], self.addrs["guardian2"], "10",
            ],
        )

        # 4. Open with 600,000 ugnot (general bucket)
        self.run_tx(
            step_id="program_a.open",
            program_tag="program_a",
            module="treasury",
            func="Open",
            role="sponsor",
            call_args=[sid],
            send="600000ugnot",
        )

        # 5. Donor funds 300,000 ugnot earmarked for reimbursements
        self.run_tx(
            step_id="program_a.fund_earmark_reimbursements",
            program_tag="program_a",
            module="treasury",
            func="Fund",
            role="donor",
            call_args=[sid, "reimbursements"],
            send="300000ugnot",
        )

        # 6. Simulate maintenance request for 700,000 -> refused ("funds are earmarked for another lane")
        maint_sim_proof = proof_digest("program_a_sim_earmark", "maintenance", 1)
        self.run_expected_sim_error(
            step_id="program_a.sim_maintenance_earmarked_elsewhere",
            program_tag="program_a",
            module="maintenance",
            func="SubmitMilestone",
            role="coordinator",
            call_args=[
                sid, "maintenance", self.addrs["payee1"],
                "700000", "100", maint_sim_proof, "Attempt to spend earmarked funds",
            ],
            expected_error="funds are earmarked for another lane",
        )

        # 7. Reimbursements files 250,000 -> finance DecidePartial 200,000 with reason -> payee1 withdraws
        reimb_proof = proof_digest("program_a", "reimbursements", 1)
        reimb_ev = evidence_commitment(id_a, "reimbursements", 1, reimb_proof)
        self.run_tx(
            step_id="program_a.reimbursements.submit_1",
            program_tag="program_a",
            module="reimbursements",
            func="SubmitExpense",
            role="clerk",
            call_args=[
                sid, "reimbursements", self.addrs["payee1"],
                "250000", "200", reimb_proof, "Cloud RPC hosting invoice",
            ],
        )
        self.run_tx(
            step_id="program_a.reimbursements.decide_partial_1",
            program_tag="program_a",
            module="reimbursements",
            func="DecidePartial",
            role="finance",
            call_args=[
                sid, "reimbursements", "1", reimb_ev,
                "200000", "Excluded non-eligible travel line item",
            ],
        )
        self.run_tx(
            step_id="program_a.reimbursements.withdraw_1",
            program_tag="program_a",
            module="treasury",
            func="Withdraw",
            role="payee1",
            call_args=[sid, "reimbursements", "1"],
        )

        # 8. Operations (escalation):
        #    Item #1: 80,000 for payee2 -> Tier 2 (<= 100,000), finance approves
        #    Item #2: 80,000 for payee2 -> Tier 3 (exposure 160,000 > 100,000), finance + 2 reviewers approve
        #    payee2 withdraws both
        ops1_proof = proof_digest("program_a", "operations", 1)
        ops1_ev = evidence_commitment(id_a, "operations", 1, ops1_proof)
        self.run_tx(
            step_id="program_a.operations.submit_1",
            program_tag="program_a",
            module="escalation",
            func="Submit",
            role="requester",
            call_args=[
                sid, "operations", self.addrs["payee2"],
                "80000", "200", ops1_proof, "Operations sprint batch 1",
            ],
        )
        self.run_tx(
            step_id="program_a.operations.review_1_finance",
            program_tag="program_a",
            module="escalation",
            func="Review",
            role="finance",
            call_args=[sid, "operations", "1", ops1_ev, "true"],
        )

        ops2_proof = proof_digest("program_a", "operations", 2)
        ops2_ev = evidence_commitment(id_a, "operations", 2, ops2_proof)
        self.run_tx(
            step_id="program_a.operations.submit_2",
            program_tag="program_a",
            module="escalation",
            func="Submit",
            role="requester",
            call_args=[
                sid, "operations", self.addrs["payee2"],
                "80000", "200", ops2_proof, "Operations sprint batch 2",
            ],
        )
        self.run_tx(
            step_id="program_a.operations.review_2_finance",
            program_tag="program_a",
            module="escalation",
            func="Review",
            role="finance",
            call_args=[sid, "operations", "2", ops2_ev, "true"],
        )
        self.run_tx(
            step_id="program_a.operations.review_2_reviewer1",
            program_tag="program_a",
            module="escalation",
            func="Review",
            role="reviewer1",
            call_args=[sid, "operations", "2", ops2_ev, "true"],
        )
        self.run_tx(
            step_id="program_a.operations.review_2_reviewer2",
            program_tag="program_a",
            module="escalation",
            func="Review",
            role="reviewer2",
            call_args=[sid, "operations", "2", ops2_ev, "true"],
        )
        self.run_tx(
            step_id="program_a.operations.withdraw_1",
            program_tag="program_a",
            module="treasury",
            func="Withdraw",
            role="payee2",
            call_args=[sid, "operations", "1"],
        )
        self.run_tx(
            step_id="program_a.operations.withdraw_2",
            program_tag="program_a",
            module="treasury",
            func="Withdraw",
            role="payee2",
            call_args=[sid, "operations", "2"],
        )

        # 9. Freeze maintenance -> simulate blocked submission ("lane is frozen")
        #    -> QueueUnfreezeLane -> wait for ETA -> ExecuteUnfreezeLane
        self.run_tx(
            step_id="program_a.freeze_maintenance",
            program_tag="program_a",
            module="treasury",
            func="FreezeLane",
            role="sponsor",
            call_args=[sid, "maintenance"],
        )
        frozen_proof = proof_digest("program_a_sim_frozen", "maintenance", 1)
        self.run_expected_sim_error(
            step_id="program_a.sim_maintenance_frozen",
            program_tag="program_a",
            module="maintenance",
            func="SubmitMilestone",
            role="coordinator",
            call_args=[
                sid, "maintenance", self.addrs["payee1"],
                "50000", "100", frozen_proof, "Blocked while maintenance lane is frozen",
            ],
            expected_error="lane is frozen",
        )
        queue_entry = self.run_tx(
            step_id="program_a.queue_unfreeze_maintenance",
            program_tag="program_a",
            module="treasury",
            func="QueueUnfreezeLane",
            role="sponsor",
            call_args=[sid, "maintenance"],
        )
        exec_step_done = self.evidence.find_completed_step(
            "program_a.execute_unfreeze_maintenance", self.paths["treasury"]
        )
        if exec_step_done is None:
            eta = parse_first_int_return(queue_entry.get("return_data", ""))
            if eta is None and queue_entry.get("block_height"):
                eta = int(queue_entry["block_height"]) + 5
            if eta is None and not self.client.dry_run:
                # Query GetProgram to read PendingUnfreezeETA
                prog_raw = self.client.query_eval(self.paths["treasury"], f"GetProgram({id_a})")
                prog = decode_program_view(prog_raw[0])
                for pol in prog["Policies"]:
                    if pol["Lane"] == "maintenance" and pol["PendingUnfreezeETA"] > 0:
                        eta = int(pol["PendingUnfreezeETA"])
                        break
            if eta is not None:
                self.evidence.data["programs"]["program_a"]["unfreeze_eta"] = eta
                self.evidence.save()
                self.client.wait_for_block(eta)
            elif self.client.dry_run:
                print("  [wait]      poll RPC /status latest_block_height >= <unfreeze ETA (tx_height + 5)>")

        self.run_tx(
            step_id="program_a.execute_unfreeze_maintenance",
            program_tag="program_a",
            module="treasury",
            func="ExecuteUnfreezeLane",
            role="sponsor",
            call_args=[sid, "maintenance"],
        )

        # 10. CloseIssuance -> FinalizeClose -> Donor redeems reimbursements (expect 100,000)
        #     -> Sponsor redeems general (expect 440,000)
        self.run_tx(
            step_id="program_a.close_issuance",
            program_tag="program_a",
            module="treasury",
            func="CloseIssuance",
            role="sponsor",
            call_args=[sid],
        )
        self.run_tx(
            step_id="program_a.finalize_close",
            program_tag="program_a",
            module="treasury",
            func="FinalizeClose",
            role="sponsor",
            call_args=[sid],
        )
        donor_redeem = self.run_tx(
            step_id="program_a.redeem_donor_reimbursements",
            program_tag="program_a",
            module="treasury",
            func="Redeem",
            role="donor",
            call_args=[sid, "reimbursements"],
        )
        sponsor_redeem = self.run_tx(
            step_id="program_a.redeem_sponsor_general",
            program_tag="program_a",
            module="treasury",
            func="Redeem",
            role="sponsor",
            call_args=[sid, ""],
        )

        if not self.client.dry_run:
            d_amt = parse_first_int_return(donor_redeem.get("return_data", ""))
            s_amt = parse_first_int_return(sponsor_redeem.get("return_data", ""))
            if d_amt is not None and d_amt != 100_000:
                raise OnyxError(f"Expected donor Redeem to return 100000, got {d_amt}")
            if s_amt is not None and s_amt != 440_000:
                raise OnyxError(f"Expected sponsor Redeem to return 440000, got {s_amt}")

        # 11. Read final GetProgram and GetDonor and assert the numbers
        self.verify_program_a(id_a)
        return id_a

    def verify_program_a(self, id_a: int) -> None:
        treasury = self.paths["treasury"]
        donor_addr = self.addrs["donor"]
        sponsor_addr = self.addrs["sponsor"]
        if self.client.dry_run:
            print(f"\n[verify] Program A read-only assertions:")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.GetProgram({id_a})')} -remote {shlex.quote(self.client.rpc)}")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.GetDonor({id_a}, address(\"{donor_addr}\"))')} -remote {shlex.quote(self.client.rpc)}")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.GetDonor({id_a}, address(\"{sponsor_addr}\"))')} -remote {shlex.quote(self.client.rpc)}")
            return

        print(f"\n[verify] Reading final GetProgram({id_a}) and GetDonor(...) ...")
        prog = decode_program_view(self.client.query_eval(treasury, f"GetProgram({id_a})")[0])
        donor_view = decode_donor_view(
            self.client.query_eval(treasury, f'GetDonor({id_a}, address("{donor_addr}"))')[0]
        )
        sponsor_view = decode_donor_view(
            self.client.query_eval(treasury, f'GetDonor({id_a}, address("{sponsor_addr}"))')[0]
        )

        policies_by_lane = {p["Lane"]: p for p in prog["Policies"]}
        reimb_earmark = policies_by_lane["reimbursements"]["Earmark"]
        maint_policy = policies_by_lane["maintenance"]

        donor_stakes = {s["Earmark"]: s for s in donor_view["Stakes"]}
        sponsor_stakes = {s["Earmark"]: s for s in sponsor_view["Stakes"]}

        checks: list[tuple[str, bool, Any, Any]] = [
            ("ProgramA.Status == 'closed'", prog["Status"] == "closed", prog["Status"], "closed"),
            ("ProgramA.Balance.Funded == 900000", prog["Balance"]["Funded"] == 900_000, prog["Balance"]["Funded"], 900_000),
            ("ProgramA.Balance.Available == 0", prog["Balance"]["Available"] == 0, prog["Balance"]["Available"], 0),
            ("ProgramA.Balance.Reserved == 0", prog["Balance"]["Reserved"] == 0, prog["Balance"]["Reserved"], 0),
            ("ProgramA.Balance.Claimable == 0", prog["Balance"]["Claimable"] == 0, prog["Balance"]["Claimable"], 0),
            ("ProgramA.Balance.Paid == 900000", prog["Balance"]["Paid"] == 900_000, prog["Balance"]["Paid"], 900_000),
            ("ProgramA.ActiveReservations == 0", prog["ActiveReservations"] == 0, prog["ActiveReservations"], 0),
            ("ProgramA.UnpaidClaims == 0", prog["UnpaidClaims"] == 0, prog["UnpaidClaims"], 0),
            ("ProgramA.General.Balance.Funded == 600000", prog["General"]["Balance"]["Funded"] == 600_000, prog["General"]["Balance"]["Funded"], 600_000),
            ("ProgramA.General.Balance.Paid == 600000", prog["General"]["Balance"]["Paid"] == 600_000, prog["General"]["Balance"]["Paid"], 600_000),
            ("ProgramA.General.Contributed == 0", prog["General"]["Contributed"] == 0, prog["General"]["Contributed"], 0),
            ("ProgramA.General.Refunded == 440000", prog["General"]["Refunded"] == 440_000, prog["General"]["Refunded"], 440_000),
            ("ProgramA.Reimbursements.Earmark.Funded == 300000", reimb_earmark["Balance"]["Funded"] == 300_000, reimb_earmark["Balance"]["Funded"], 300_000),
            ("ProgramA.Reimbursements.Earmark.Paid == 300000", reimb_earmark["Balance"]["Paid"] == 300_000, reimb_earmark["Balance"]["Paid"], 300_000),
            ("ProgramA.Reimbursements.Earmark.Contributed == 0", reimb_earmark["Contributed"] == 0, reimb_earmark["Contributed"], 0),
            ("ProgramA.Reimbursements.Earmark.Refunded == 100000", reimb_earmark["Refunded"] == 100_000, reimb_earmark["Refunded"], 100_000),
            ("ProgramA.Maintenance.Frozen == False", maint_policy["Frozen"] is False, maint_policy["Frozen"], False),
            ("GetDonor(donor).reimbursements.Redeemed == 100000", donor_stakes.get("reimbursements", {}).get("Redeemed") == 100_000, donor_stakes.get("reimbursements", {}).get("Redeemed"), 100_000),
            ("GetDonor(donor).reimbursements.Contributed == 0", donor_stakes.get("reimbursements", {}).get("Contributed") == 0, donor_stakes.get("reimbursements", {}).get("Contributed"), 0),
            ("GetDonor(sponsor).general.Redeemed == 440000", sponsor_stakes.get("", {}).get("Redeemed") == 440_000, sponsor_stakes.get("", {}).get("Redeemed"), 440_000),
            ("GetDonor(sponsor).general.Contributed == 0", sponsor_stakes.get("", {}).get("Contributed") == 0, sponsor_stakes.get("", {}).get("Contributed"), 0),
        ]

        failures = [c for c in checks if not c[1]]
        self.evidence.data["assertions"]["program_a"] = {
            "passed": len(failures) == 0,
            "checks": [
                {"name": name, "ok": ok, "actual": actual, "expected": expected}
                for name, ok, actual, expected in checks
            ],
            "get_program": prog,
            "get_donor_donor": donor_view,
            "get_donor_sponsor": sponsor_view,
        }
        self.evidence.save()

        if failures:
            msg = "\n".join(f"  FAIL {n}: actual={a!r}, expected={e!r}" for n, _, a, e in failures)
            raise OnyxError(f"Program A final assertions failed:\n{msg}")
        print(f"[verify] Program A: ALL {len(checks)} assertions PASSED!")

    def run_program_b(
        self,
        id_a: int,
        tag: str = "program_b",
        schedule: tuple[str, str, str] = ("200000", "800000", "200000"),
        hold: str = "150000",
        title: str = "Gno Ecosystem Q1 Earmarked Grant",
    ) -> int:
        print("\n============================================================")
        print("Program B: Live ACTIVE Showcase for Judges")
        print("============================================================")
        reviewers_csv = ",".join(self.addrs[r] for r in ("reviewer1", "reviewer2", "reviewer3"))

        # 1. CreateProgram with long horizon (~18+ days on Onyx)
        create_entry = self.run_tx(
            step_id=f"{tag}.create",
            program_tag=tag,
            module="treasury",
            func="CreateProgram",
            role="sponsor",
            call_args=[
                title,
                "",         # asset -> ugnot
                "100000",   # reserveFloor
                schedule[0],  # periodBlocks
                schedule[1],  # issueBlocks
                schedule[2],  # maxHold
                "10",       # govDelay
            ],
        )
        id_b = self.resolve_program_id(tag, create_entry, dry_default=id_a + 1)
        self.evidence.data["programs"][tag] = {
            **self.evidence.data["programs"].get(tag, {}),
            "id": id_b,
            "pkgpath": self.paths["treasury"],
            "title": title,
            "status_goal": "active",
        }
        self.evidence.save()
        sid = str(id_b)

        # 2. AddPolicy (all 4 policy kinds, plus the AI agent's optimistic lane)
        for lane, module, pcap, icap, breach in (
            ("maintenance", "maintenance", "800000", "600000", "false"),
            ("reimbursements", "reimbursements", "600000", "400000", "false"),
            ("operations", "escalation", "600000", "300000", "false"),
            ("emergency", "optimistic", "400000", "250000", "true"),
            (AGENT_LANE, "optimistic", str(AGENT_PERIOD_CAP), str(AGENT_ITEM_CAP), "false"),
        ):
            self.run_tx(
                step_id=f"{tag}.add_policy.{lane}",
                program_tag=tag,
                module="treasury",
                func="AddPolicy",
                role="sponsor",
                call_args=[sid, lane, self.paths[module], pcap, icap, breach],
            )

        # 3. Configure all 4 policy realms
        self.run_tx(
            step_id=f"{tag}.configure.maintenance",
            program_tag=tag,
            module="maintenance",
            func="Configure",
            role="sponsor",
            call_args=[sid, "maintenance", self.addrs["coordinator"], reviewers_csv, "2"],
        )
        self.run_tx(
            step_id=f"{tag}.configure.reimbursements",
            program_tag=tag,
            module="reimbursements",
            func="Configure",
            role="sponsor",
            call_args=[sid, "reimbursements", self.addrs["clerk"], self.addrs["finance"]],
        )
        self.run_tx(
            step_id=f"{tag}.configure.operations",
            program_tag=tag,
            module="escalation",
            func="Configure",
            role="sponsor",
            call_args=[
                sid, "operations",
                self.addrs["requester"], self.addrs["petty"], self.addrs["finance"],
                reviewers_csv, "2", "20000", "100000",
            ],
        )
        self.run_tx(
            step_id=f"{tag}.configure.emergency",
            program_tag=tag,
            module="optimistic",
            func="Configure",
            role="sponsor",
            call_args=[
                sid, "emergency",
                self.addrs["proposer"], self.addrs["guardian1"], self.addrs["guardian2"], "50000",
            ],
        )
        self.run_tx(
            step_id=f"{tag}.configure.agent",
            program_tag=tag,
            module="optimistic",
            func="Configure",
            role="sponsor",
            call_args=[
                sid, AGENT_LANE,
                self.addrs["agent"], self.addrs["guardian1"], self.addrs["guardian2"],
                str(AGENT_CHALLENGE_BLOCKS),
            ],
        )

        # 4. General funding (800,000) + earmarks for reimbursements (400,000) and the agent (150,000)
        self.run_tx(
            step_id=f"{tag}.open",
            program_tag=tag,
            module="treasury",
            func="Open",
            role="sponsor",
            call_args=[sid],
            send="800000ugnot",
        )
        self.run_tx(
            step_id=f"{tag}.fund_earmark_reimbursements",
            program_tag=tag,
            module="treasury",
            func="Fund",
            role="donor",
            call_args=[sid, "reimbursements"],
            send="400000ugnot",
        )
        self.run_tx(
            step_id=f"{tag}.fund_earmark_agent",
            program_tag=tag,
            module="treasury",
            func="Fund",
            role="donor",
            call_args=[sid, AGENT_LANE],
            send=f"{AGENT_EARMARK}ugnot",
        )

        # 5. One pending request per policy kind (long holdBlocks=150000 so they remain live for judges)
        #    - maintenance: 300,000 (from general), 1 of 2 reviewer votes cast
        #    - reimbursements: 150,000 (from earmark), awaiting finance officer
        #    - operations (escalation): 120,000 (Tier 3, from general), finance officer voted, awaiting 2 reviewers
        #    - emergency (optimistic): 180,000 (from general), in 50,000-block challenge window
        #    Resulting free funds: general=200,000 (100k free + 100k floor), reimbursements earmark=250,000
        b_maint_proof = proof_digest(tag, "maintenance", 1)
        b_maint_ev = evidence_commitment(id_b, "maintenance", 1, b_maint_proof)
        self.run_tx(
            step_id=f"{tag}.maintenance.submit_1",
            program_tag=tag,
            module="maintenance",
            func="SubmitMilestone",
            role="coordinator",
            call_args=[
                sid, "maintenance", self.addrs["payee1"],
                "300000", hold, b_maint_proof, "Validator telemetry and audit",
            ],
        )
        self.run_tx(
            step_id=f"{tag}.maintenance.vote_1_reviewer1",
            program_tag=tag,
            module="maintenance",
            func="Vote",
            role="reviewer1",
            call_args=[sid, "maintenance", "1", b_maint_ev, "true"],
        )

        b_reimb_proof = proof_digest(tag, "reimbursements", 1)
        self.run_tx(
            step_id=f"{tag}.reimbursements.submit_1",
            program_tag=tag,
            module="reimbursements",
            func="SubmitExpense",
            role="clerk",
            call_args=[
                sid, "reimbursements", self.addrs["payee1"],
                "150000", hold, b_reimb_proof, "Onyx RPC and indexer hosting",
            ],
        )

        b_ops_proof = proof_digest(tag, "operations", 1)
        b_ops_ev = evidence_commitment(id_b, "operations", 1, b_ops_proof)
        self.run_tx(
            step_id=f"{tag}.operations.submit_1",
            program_tag=tag,
            module="escalation",
            func="Submit",
            role="requester",
            call_args=[
                sid, "operations", self.addrs["payee2"],
                "120000", hold, b_ops_proof, "Core infra vendor retainer",
            ],
        )
        self.run_tx(
            step_id=f"{tag}.operations.review_1_finance",
            program_tag=tag,
            module="escalation",
            func="Review",
            role="finance",
            call_args=[sid, "operations", "1", b_ops_ev, "true"],
        )

        b_emerg_proof = proof_digest(tag, "emergency", 1)
        self.run_tx(
            step_id=f"{tag}.emergency.propose_1",
            program_tag=tag,
            module="optimistic",
            func="Propose",
            role="proposer",
            call_args=[
                sid, "emergency", self.addrs["payee1"],
                "180000", hold, b_emerg_proof, "Hotfix incident response reserve",
            ],
        )

        # 6. The AI agent lane: settled, refused, vetoed and open proposals
        self.run_agent_lane(id_b, tag, hold)

        self.verify_program_b(id_b, tag)
        return id_b

    def verify_program_b(self, id_b: int, tag: str = "program_b") -> None:
        treasury = self.paths["treasury"]
        if self.client.dry_run:
            print(f"\n[verify] Program B read-only checks:")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.GetProgram({id_b})')} -remote {shlex.quote(self.client.rpc)}")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.CheckSpend({id_b}, \"maintenance\", 300000)')} -remote {shlex.quote(self.client.rpc)}")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.CheckSpend({id_b}, \"maintenance\", 150000)')} -remote {shlex.quote(self.client.rpc)}")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.CheckSpend({id_b}, \"reimbursements\", 300000)')} -remote {shlex.quote(self.client.rpc)}")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.CheckSpend({id_b}, \"emergency\", 150000)')} -remote {shlex.quote(self.client.rpc)}")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.CheckSpend({id_b}, \"{AGENT_LANE}\", 80000)')} -remote {shlex.quote(self.client.rpc)}")
            print(f"  gnokey query vm/qeval -data {shlex.quote(f'{treasury}.CheckSpend({id_b}, \"{AGENT_LANE}\", 50000)')} -remote {shlex.quote(self.client.rpc)}")
            return

        print(f"\n[verify] Reading Program B state and live CheckSpend routes ...")
        prog = decode_program_view(self.client.query_eval(treasury, f"GetProgram({id_b})")[0])
        chk_earmark = decode_spend_check(
            self.client.query_eval(treasury, f'CheckSpend({id_b}, "maintenance", 300000)')[0]
        )
        chk_floor = decode_spend_check(
            self.client.query_eval(treasury, f'CheckSpend({id_b}, "maintenance", 150000)')[0]
        )
        chk_reimb = decode_spend_check(
            self.client.query_eval(treasury, f'CheckSpend({id_b}, "reimbursements", 300000)')[0]
        )
        chk_emerg = decode_spend_check(
            self.client.query_eval(treasury, f'CheckSpend({id_b}, "emergency", 150000)')[0]
        )
        chk_agent_over = decode_spend_check(
            self.client.query_eval(treasury, f'CheckSpend({id_b}, "{AGENT_LANE}", 80000)')[0]
        )
        chk_agent_ok = decode_spend_check(
            self.client.query_eval(treasury, f'CheckSpend({id_b}, "{AGENT_LANE}", 50000)')[0]
        )
        agent_policy = next((pol for pol in prog["Policies"] if pol["Lane"] == AGENT_LANE), None)
        agent_ledger = agent_policy["Earmark"]["Balance"] if agent_policy else {}

        # Agent lane after its story: 40,000 settled and paid, 45,000 vetoed and released, 30,000 open.
        checks = [
            ("ProgramB.Status == 'active'", prog["Status"] == "active", prog["Status"], "active"),
            ("ProgramB.Balance.Funded == 1350000", prog["Balance"]["Funded"] == 1_350_000, prog["Balance"]["Funded"], 1_350_000),
            ("ProgramB.Balance.Available == 530000", prog["Balance"]["Available"] == 530_000, prog["Balance"]["Available"], 530_000),
            ("ProgramB.Balance.Reserved == 780000", prog["Balance"]["Reserved"] == 780_000, prog["Balance"]["Reserved"], 780_000),
            ("ProgramB.Balance.Paid == 40000", prog["Balance"]["Paid"] == 40_000, prog["Balance"]["Paid"], 40_000),
            ("ProgramB.ActiveReservations == 5", prog["ActiveReservations"] == 5, prog["ActiveReservations"], 5),
            ("ProgramB.agent.Earmark.Available == 80000", agent_ledger.get("Available") == 80_000, agent_ledger.get("Available"), 80_000),
            ("ProgramB.agent.Earmark.Reserved == 30000", agent_ledger.get("Reserved") == 30_000, agent_ledger.get("Reserved"), 30_000),
            ("ProgramB.agent.Used == 70000", (agent_policy or {}).get("Used") == 70_000, (agent_policy or {}).get("Used"), 70_000),
            ("ProgramB.CheckSpend(agent, 80k) == item_cap", (not chk_agent_over["Allowed"]) and chk_agent_over["BindingConstraint"] == "item_cap", chk_agent_over["BindingConstraint"], "item_cap"),
            ("ProgramB.CheckSpend(agent, 50k) == Allowed", chk_agent_ok["Allowed"] is True, chk_agent_ok["Allowed"], True),
            ("ProgramB.CheckSpend(maint, 300k) == earmarked_elsewhere", (not chk_earmark["Allowed"]) and chk_earmark["BindingConstraint"] == "earmarked_elsewhere", chk_earmark["BindingConstraint"], "earmarked_elsewhere"),
            ("ProgramB.CheckSpend(maint, 150k) == reserve_floor", (not chk_floor["Allowed"]) and chk_floor["BindingConstraint"] == "reserve_floor", chk_floor["BindingConstraint"], "reserve_floor"),
            ("ProgramB.CheckSpend(reimb, 300k) == Allowed", chk_reimb["Allowed"] is True, chk_reimb["Allowed"], True),
            ("ProgramB.CheckSpend(emerg, 150k) == Allowed", chk_emerg["Allowed"] is True, chk_emerg["Allowed"], True),
        ]
        failures = [c for c in checks if not c[1]]
        self.evidence.data["assertions"][tag] = {
            "passed": len(failures) == 0,
            "checks": [
                {"name": name, "ok": ok, "actual": actual, "expected": expected}
                for name, ok, actual, expected in checks
            ],
            "get_program": prog,
            "check_spend": {
                "maintenance_300000": chk_earmark,
                "maintenance_150000": chk_floor,
                "reimbursements_300000": chk_reimb,
                "emergency_150000": chk_emerg,
                "agent_80000": chk_agent_over,
                "agent_50000": chk_agent_ok,
            },
        }
        self.evidence.save()
        if failures:
            msg = "\n".join(f"  FAIL {n}: actual={a!r}, expected={e!r}" for n, _, a, e in failures)
            raise OnyxError(f"{tag} live assertions failed:\n{msg}")
        print(f"[verify] {tag}: ALL {len(checks)} live assertions PASSED!")

    def live_urls(self, id_b: int) -> dict[str, str]:
        g = self.client.gnoweb
        t = self.paths["treasury"]
        m = self.paths["maintenance"]
        r = self.paths["reimbursements"]
        e = self.paths["escalation"]
        o = self.paths["optimistic"]
        donor = self.addrs["donor"]
        sponsor = self.addrs["sponsor"]
        return {
            "program": gnoweb_url(g, t, f"{id_b}"),
            "donor_receipt_donor": gnoweb_url(g, t, f"{id_b}/donor/{donor}"),
            "donor_receipt_sponsor": gnoweb_url(g, t, f"{id_b}/donor/{sponsor}"),
            "earmark_reimbursements": gnoweb_url(g, t, f"{id_b}/earmark/reimbursements"),
            "earmark_general": gnoweb_url(g, t, f"{id_b}/earmark/general"),
            "check_maintenance_earmarked_elsewhere": gnoweb_url(g, t, f"{id_b}/check/maintenance/300000"),
            "check_maintenance_reserve_floor": gnoweb_url(g, t, f"{id_b}/check/maintenance/150000"),
            "check_reimbursements_pass": gnoweb_url(g, t, f"{id_b}/check/reimbursements/300000"),
            "check_emergency_floor_breach_pass": gnoweb_url(g, t, f"{id_b}/check/emergency/150000"),
            "maintenance_pending_item": gnoweb_url(g, m, f"{id_b}/maintenance/1"),
            "reimbursements_pending_item": gnoweb_url(g, r, f"{id_b}/reimbursements/1"),
            "operations_lane": gnoweb_url(g, e, f"{id_b}/operations"),
            "operations_pending_item": gnoweb_url(g, e, f"{id_b}/operations/1"),
            "emergency_pending_item": gnoweb_url(g, o, f"{id_b}/emergency/1"),
            "agent_lane": gnoweb_url(g, o, f"{id_b}/{AGENT_LANE}"),
            "agent_settled_item": gnoweb_url(g, o, f"{id_b}/{AGENT_LANE}/1"),
            "agent_vetoed_item": gnoweb_url(g, o, f"{id_b}/{AGENT_LANE}/2"),
            "agent_open_item": gnoweb_url(g, o, f"{id_b}/{AGENT_LANE}/3"),
            "earmark_agent": gnoweb_url(g, t, f"{id_b}/earmark/{AGENT_LANE}"),
            "check_agent_item_cap": gnoweb_url(g, t, f"{id_b}/check/{AGENT_LANE}/80000"),
        }

    def build_urls(self, id_a: int, id_b: int) -> dict[str, Any]:
        g = self.client.gnoweb
        t = self.paths["treasury"]
        m = self.paths["maintenance"]
        r = self.paths["reimbursements"]
        e = self.paths["escalation"]
        o = self.paths["optimistic"]
        donor = self.addrs["donor"]
        sponsor = self.addrs["sponsor"]
        return {
            "directory": gnoweb_url(g, t),
            "program_a": {
                "program": gnoweb_url(g, t, f"{id_a}"),
                "donor_receipt_donor": gnoweb_url(g, t, f"{id_a}/donor/{donor}"),
                "donor_receipt_sponsor": gnoweb_url(g, t, f"{id_a}/donor/{sponsor}"),
                "earmark_reimbursements": gnoweb_url(g, t, f"{id_a}/earmark/reimbursements"),
                "earmark_general": gnoweb_url(g, t, f"{id_a}/earmark/general"),
                "reimbursements_partial_item": gnoweb_url(g, r, f"{id_a}/reimbursements/1"),
                "operations_lane": gnoweb_url(g, e, f"{id_a}/operations"),
                "operations_tier2_item": gnoweb_url(g, e, f"{id_a}/operations/1"),
                "operations_tier3_item": gnoweb_url(g, e, f"{id_a}/operations/2"),
            },
            "program_b": self.live_urls(id_b),
        }


def cmd_showcase(client: OnyxClient, args: argparse.Namespace) -> int:
    paths = load_package_paths(include_examples=False)
    existing_keys = client.list_keys()

    addrs: dict[str, str] = {}
    missing_keys: list[str] = []
    for spec in SHOWCASE_ACCOUNTS:
        if spec.key in existing_keys:
            addrs[spec.role] = existing_keys[spec.key]
        else:
            missing_keys.append(spec.key)
            addrs[spec.role] = f"<addr:{spec.key}>"

    if missing_keys and not client.dry_run:
        raise OnyxError(
            "Missing showcase keys in gnokey keybase (run `accounts` first): "
            + ", ".join(missing_keys)
        )

    # Verify core packages are live before broadcasting
    if not client.dry_run:
        for name in ("budget", "treasury", "maintenance", "reimbursements", "optimistic", "escalation"):
            meta = client.query_pkg_meta(paths[name])
            if str(meta.get("status", "")).lower() != "live":
                raise OnyxError(
                    f"Package {name} ({paths[name]}) is not live (status={meta.get('status')}); run `deploy` first."
                )

    evidence_path = Path(args.evidence)
    if getattr(args, "reset_evidence", False) and not client.dry_run and evidence_path.is_file():
        evidence_path.unlink()

    evidence = EvidenceStore(
        evidence_path,
        rpc=client.rpc,
        chain_id=client.chain_id,
        gnoweb=client.gnoweb,
        dry_run=client.dry_run,
    )
    evidence.data["accounts"] = {
        spec.role: {"key": spec.key, "address": addrs[spec.role]}
        for spec in SHOWCASE_ACCOUNTS
    }
    for name, pkgpath in paths.items():
        evidence.data["packages"].setdefault(name, {"path": pkgpath})
    evidence.save()

    runner = ShowcaseRunner(client, evidence, paths, addrs)
    id_a = runner.run_program_a()
    id_b = runner.run_program_b(id_a)

    urls = runner.build_urls(id_a, id_b)
    evidence.data["urls"] = urls
    evidence.save()

    print("\n=== Gnoweb Showcase URLs ===")
    print(f"Directory : {urls['directory']}")
    for section in ("program_a", "program_b"):
        print(f"\n[{section}]")
        for k, v in urls[section].items():
            print(f"  {k:<38} {v}")

    if not client.dry_run:
        print(f"\nEvidence written to {evidence_path}")
    return 0


def cmd_live_showcase(client: OnyxClient, args: argparse.Namespace) -> int:
    """Runs one more copy of the live Program B story under a new evidence tag.

    Program B's pending requests lapse after its hold window, so a fresh copy with longer
    schedules keeps a live fund in front of judges without touching the deployed packages.
    """
    paths = load_package_paths(include_examples=False)
    existing_keys = client.list_keys()
    addrs: dict[str, str] = {}
    for spec in SHOWCASE_ACCOUNTS:
        if spec.key not in existing_keys and not client.dry_run:
            raise OnyxError(f"Missing showcase key {spec.key} (run `accounts` first)")
        addrs[spec.role] = existing_keys.get(spec.key, f"<addr:{spec.key}>")
    if not client.dry_run:
        for name in ("budget", "treasury", "maintenance", "reimbursements", "optimistic", "escalation"):
            meta = client.query_pkg_meta(paths[name])
            if str(meta.get("status", "")).lower() != "live":
                raise OnyxError(f"Package {name} ({paths[name]}) is not live")
    if int(args.hold_blocks) > int(args.max_hold):
        raise OnyxError("--hold-blocks must not exceed --max-hold")
    evidence = EvidenceStore(
        Path(args.evidence),
        rpc=client.rpc,
        chain_id=client.chain_id,
        gnoweb=client.gnoweb,
        dry_run=client.dry_run,
    )
    id_a = int(evidence.data.get("programs", {}).get("program_a", {}).get("id") or 1)
    runner = ShowcaseRunner(client, evidence, paths, addrs)
    program_id = runner.run_program_b(
        id_a,
        tag=args.tag,
        schedule=(str(args.period_blocks), str(args.issue_blocks), str(args.max_hold)),
        hold=str(args.hold_blocks),
        title=args.title,
    )
    evidence.data.setdefault("urls", {})[args.tag] = runner.live_urls(program_id)
    evidence.save()
    print(f"\n[{args.tag}] Fund #{program_id}")
    for k, v in evidence.data["urls"][args.tag].items():
        print(f"  {k:<38} {v}")
    return 0


# ---------------------------------------------------------------------------
# Subcommand: status
# ---------------------------------------------------------------------------

def cmd_status(client: OnyxClient, args: argparse.Namespace) -> int:
    print("=== Onyx Release 5 Status ===")
    try:
        sync = client.rpc_status()
        print(
            f"RPC           : {client.rpc} (chain={client.chain_id})\n"
            f"Block height  : {sync.get('latest_block_height')} ({sync.get('latest_block_time')})"
        )
    except OnyxError as exc:
        print(f"RPC           : {client.rpc} (ERROR: {exc})")

    gas_unit, price_amt, denom = client.query_gas_price()
    storage_price = client.query_storage_price()
    print(f"Gas price     : {price_amt}{denom} / {gas_unit} gas")
    print(f"Storage price : {storage_price} ugnot/byte")

    print("\n--- Accounts ---")
    existing = client.list_keys()
    deployer_addr = existing.get(client.deployer_key)
    if deployer_addr:
        dbal = client.query_balance(deployer_addr)
        print(f"{'deployer':<13} {client.deployer_key:<22} {deployer_addr}  {format_gnot(dbal)}")
    else:
        print(f"{'deployer':<13} {client.deployer_key:<22} <missing>")

    for spec in SHOWCASE_ACCOUNTS:
        addr = existing.get(spec.key)
        target = target_ugnot_for_account(spec, args.default_gnot, args.high_gnot)
        if not addr:
            print(f"{spec.role:<13} {spec.key:<22} {'<missing>':<40}  target={target:,} ugnot")
            continue
        bal = client.query_balance(addr)
        flag = "OK" if bal >= target else f"LOW (-{target - bal:,})"
        print(f"{spec.role:<13} {spec.key:<22} {addr}  {bal:>10,} ugnot  [{flag}]")

    print("\n--- Packages (from gnomod.toml) ---")
    paths = load_package_paths(include_examples=True)
    for spec in PACKAGE_ORDER:
        pkgpath = paths[spec.name]
        pkg_bytes = package_source_bytes(REPO_ROOT / spec.rel_dir)
        try:
            meta = client.query_pkg_meta(pkgpath)
            st = meta.get("status", "unknown")
            ht = meta.get("height", "-")
        except OnyxError as exc:
            st = f"error ({exc})"
            ht = "-"
        print(f"{spec.name:<15} status={str(st):<8} height={str(ht):<9} size={pkg_bytes:>6,}B  {pkgpath}")

    print("\n--- Evidence Summary ---")
    ev_path = Path(args.evidence)
    if not ev_path.is_file():
        print(f"No evidence file yet at {ev_path}")
        return 0
    data = json.loads(ev_path.read_text(encoding="utf-8"))
    steps = data.get("steps", [])
    ok_n = sum(1 for s in steps if s.get("status") == "ok")
    sim_n = sum(1 for s in steps if s.get("status") == "expected_error")
    err_n = sum(1 for s in steps if s.get("status") not in ("ok", "expected_error"))
    print(f"File          : {ev_path} (updated {data.get('updated_at')})")
    print(f"Steps         : total={len(steps)} (ok={ok_n}, expected_error={sim_n}, other={err_n})")
    for tag, info in data.get("programs", {}).items():
        assertion = data.get("assertions", {}).get(tag, {})
        passed = assertion.get("passed")
        print(f"Program {tag:<10}: id={info.get('id')} title={info.get('title')!r} assertions_passed={passed}")
    return 0


# ---------------------------------------------------------------------------
# Subcommand: plan (dry-run across phases)
# ---------------------------------------------------------------------------

def cmd_plan(client: OnyxClient, args: argparse.Namespace) -> int:
    dry_client = OnyxClient(
        rpc=client.rpc,
        chain_id=client.chain_id,
        gnoweb=client.gnoweb,
        gno_home=client.gno_home,
        deployer_key=client.deployer_key,
        dry_run=True,
    )
    phase = args.phase
    if phase in ("all", "accounts"):
        cmd_accounts(dry_client, args)
        print()
    if phase in ("all", "deploy"):
        cmd_deploy(dry_client, args)
        print()
    if phase in ("all", "showcase"):
        cmd_showcase(dry_client, args)
    return 0


# ---------------------------------------------------------------------------
# CLI entrypoint
# ---------------------------------------------------------------------------

def add_common_flags(parser: argparse.ArgumentParser, *, suppress_defaults: bool = False) -> None:
    def opt(val: Any) -> Any:
        return argparse.SUPPRESS if suppress_defaults else val

    parser.add_argument("--rpc", default=opt(DEFAULT_RPC), help=f"Onyx RPC URL (default: {DEFAULT_RPC})")
    parser.add_argument("--chain-id", default=opt(DEFAULT_CHAIN_ID), help=f"Chain ID (default: {DEFAULT_CHAIN_ID})")
    parser.add_argument("--gnoweb", default=opt(DEFAULT_GNOWEB), help=f"gnoweb base URL (default: {DEFAULT_GNOWEB})")
    parser.add_argument("--home", type=Path, default=opt(DEFAULT_GNO_HOME), help=f"gnokey home directory (default: {DEFAULT_GNO_HOME})")
    parser.add_argument("--deployer-key", default=opt(DEFAULT_DEPLOYER_KEY), help=f"Deployer key name (default: {DEFAULT_DEPLOYER_KEY})")
    parser.add_argument("--evidence", type=Path, default=opt(DEFAULT_EVIDENCE_PATH), help=f"Evidence JSON path (default: {DEFAULT_EVIDENCE_PATH})")
    parser.add_argument("--dry-run", action="store_true", default=opt(False), help="Print exact gnokey commands without broadcasting or mutating keys")


def build_parser() -> argparse.ArgumentParser:
    root_common = argparse.ArgumentParser(add_help=False)
    add_common_flags(root_common, suppress_defaults=False)

    sub_common = argparse.ArgumentParser(add_help=False)
    add_common_flags(sub_common, suppress_defaults=True)

    parser = argparse.ArgumentParser(
        description="Deploy and showcase Earmarked release 5 on Onyx (onyx-1).",
        parents=[root_common],
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_plan = sub.add_parser("plan", parents=[sub_common], help="Dry-run plan printing exact gnokey commands (never broadcasts)")
    p_plan.add_argument("--phase", choices=("all", "accounts", "deploy", "showcase"), default="all")
    p_plan.add_argument("--default-gnot", type=float, default=5.0, help="Target GNOT for standard showcase accounts (default: 5)")
    p_plan.add_argument("--high-gnot", type=float, default=10.0, help="Target GNOT for sponsor and donor accounts (default: 10)")
    p_plan.add_argument("--skip-fund", action="store_true", help="Skip funding commands in accounts plan")
    p_plan.add_argument("--skip-examples", action="store_true", help="Skip examples/custom_policy and examples/dao_sponsor")
    p_plan.add_argument("--deposit-multiplier", type=float, default=5.0, help="Storage deposit multiplier over source bytes (default: 5.0)")
    p_plan.add_argument("--activation-timeout", type=int, default=1800, help="Seconds to wait per package for GPAS live status (0 = no timeout)")

    p_acc = sub.add_parser("accounts", parents=[sub_common], help="Create missing showcase keys and top up balances from deployer")
    p_acc.add_argument("--default-gnot", type=float, default=5.0, help="Target GNOT for standard showcase accounts (default: 5)")
    p_acc.add_argument("--high-gnot", type=float, default=10.0, help="Target GNOT for sponsor and donor accounts (default: 10)")
    p_acc.add_argument("--skip-fund", action="store_true", help="Only create keys; do not top up balances")

    p_dep = sub.add_parser("deploy", parents=[sub_common], help="Deploy release 5 packages in dependency order and wait for GPAS live")
    p_dep.add_argument("--skip-examples", action="store_true", help="Skip examples/custom_policy and examples/dao_sponsor")
    p_dep.add_argument("--deposit-multiplier", type=float, default=5.0, help="Storage deposit multiplier over source bytes (default: 5.0)")
    p_dep.add_argument("--activation-timeout", type=int, default=1800, help="Seconds to wait per package for GPAS live status (0 = no timeout)")

    p_show = sub.add_parser("showcase", parents=[sub_common], help="Run release 5 showcase Programs A & B and record docs/evidence/release-5.json")
    p_show.add_argument("--reset-evidence", action="store_true", help="Ignore/delete existing evidence JSON and start fresh")

    p_live = sub.add_parser("live-showcase", parents=[sub_common], help="Run another copy of the live Program B story with longer schedules")
    p_live.add_argument("--tag", default="program_c", help="Evidence tag for the new program (default: program_c)")
    p_live.add_argument("--title", default="Gno Ecosystem Q1 Earmarked Grant")
    p_live.add_argument("--period-blocks", type=int, default=1_000_000)
    p_live.add_argument("--issue-blocks", type=int, default=3_000_000)
    p_live.add_argument("--max-hold", type=int, default=1_000_000)
    p_live.add_argument("--hold-blocks", type=int, default=900_000, help="Hold for each pending request (default: 900,000 blocks)")

    p_stat = sub.add_parser("status", parents=[sub_common], help="Show account balances, package statuses, and evidence summary")
    p_stat.add_argument("--default-gnot", type=float, default=5.0)
    p_stat.add_argument("--high-gnot", type=float, default=10.0)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    dry_run = bool(getattr(args, "dry_run", False) or args.command == "plan")

    client = OnyxClient(
        rpc=args.rpc,
        chain_id=args.chain_id,
        gnoweb=args.gnoweb,
        gno_home=args.home,
        deployer_key=args.deployer_key,
        dry_run=dry_run,
    )

    try:
        if args.command == "plan":
            return cmd_plan(client, args)
        if args.command == "accounts":
            return cmd_accounts(client, args)
        if args.command == "deploy":
            return cmd_deploy(client, args)
        if args.command == "showcase":
            return cmd_showcase(client, args)
        if args.command == "live-showcase":
            return cmd_live_showcase(client, args)
        if args.command == "status":
            return cmd_status(client, args)
        parser.error(f"Unknown command: {args.command}")
    except OnyxError as exc:
        print(f"\nERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
