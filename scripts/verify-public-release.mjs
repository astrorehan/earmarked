import assert from "node:assert/strict";
import { parseArgs } from "node:util";

const { values: { app, ref } } = parseArgs({
  options: {
    app: { type: "string", default: "https://shared-budget-onyx.vercel.app" },
    ref: { type: "string", default: "main" },
  },
});
const rpc = "https://rpc.onyx.testnets.gno.land";
const repository = "astrorehan/shared-budget";
const treasury = "gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury";
const custody = "g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm";
const contributor = "g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt";
const recipient = "g15d6xutfpf8vmk8uymle29606y68c0k8gc8v9jj";
const video = "/demo/earmarked.webm";

async function read(url, headers) {
  let response;
  let body;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": "shared-budget-release-smoke", ...headers },
      signal: AbortSignal.timeout(15_000),
    });
    body = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw new Error(`Transport error for ${url} (${error.cause?.code ?? error.message})`);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return { response, body };
}

async function json(url) {
  const { body } = await read(url);
  try {
    return JSON.parse(body);
  } catch {
    assert.fail(`Expected JSON from ${url}`);
  }
}

async function query(path, expression) {
  const url = new URL("/abci_query", rpc);
  url.search = new URLSearchParams({
    path: JSON.stringify(path),
    data: `0x${Buffer.from(expression).toString("hex")}`,
  });
  const base = (await json(url))?.result?.response?.ResponseBase;
  assert.ok(base?.Data && !base.Error, base?.Error?.value ?? `Missing ${path} result`);
  return Buffer.from(base.Data, "base64").toString();
}

function api(params) {
  const url = new URL("/api/treasury", app);
  url.search = new URLSearchParams(params);
  return json(url);
}

async function probe(label, check) {
  try {
    const detail = await check();
    console.log(`PASS ${label}${detail ? ` — ${detail}` : ""}`);
    return detail;
  } catch (error) {
    const detail = error.code === "ERR_ASSERTION" ? `Mismatch: ${error.message}` : error.message;
    console.error(`FAIL ${label} — ${detail}`);
    process.exitCode = 1;
  }
}

function verifyEvent(events, type, expected) {
  const matches = events?.filter((event) => event.type === type && event.pkg_path === `${treasury}/v4`);
  assert.equal(matches?.length, 1, `Expected one ${type} event`);
  const attrs = Object.fromEntries(matches[0].attrs.map(({ key, value }) => [key, value]));
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(attrs[key], value, `Unexpected ${type}.${key}`);
  }
}

function verifyReceipt({ label, hash, height, amount, sender, recipient, type, attrs }) {
  const rawUrl = `${rpc}/tx?hash=0x${hash}`;
  const expected = { program: "1", amount, ...attrs };
  const detail = `${amount}ugnot at block ${height}`;
  return Promise.all([
    probe(`Onyx v4 ${label}`, async () => {
      const result = (await json(rawUrl))?.result;
      assert.equal(result?.height, height);
      assert.equal(Buffer.from(result.hash, "base64").toString("hex"), hash);
      const tx = result.tx_result?.ResponseBase;
      assert.equal(tx?.Error, null);
      const transfers = tx.Events?.filter((event) => event["@type"] === "/bank.TransferEvent");
      assert.equal(transfers?.length, 1, "Expected one bank transfer");
      assert.equal(transfers[0].coins, `${amount}ugnot`);
      assert.equal(transfers[0].from, sender);
      assert.equal(transfers[0].to, recipient);
      verifyEvent(tx.Events, type, expected);
      return detail;
    }),
    probe(`App v4 ${label} receipt`, async () => {
      const proof = await api({ view: "proof", hash });
      assert.equal(proof?.status, "success");
      assert.equal(proof.hash, hash);
      assert.equal(proof.height, height);
      assert.equal(proof.rawRpcUrl, rawUrl);
      const count = proof.transfers?.length;
      assert.ok(count === 1, `Expected one displayed transfer, got ${count}`);
      const transfer = proof.transfers[0];
      assert.equal(transfer.amount, amount);
      assert.equal(transfer.denom, "ugnot");
      assert.equal(transfer.sender, sender);
      assert.equal(transfer.recipient, recipient);
      assert.equal(transfer.source, "bank");
      verifyEvent(proof.events, type, expected);
      return detail;
    }),
  ]);
}

async function verifyVideo(url, appAsset) {
  const { response, body } = await read(url, { Range: "bytes=0-63" });
  const mime = response.headers.get("content-type");
  if (appAsset) assert.match(mime ?? "", /^video\/webm(?:;|$)/i, `Expected video/webm, got ${mime} (HTTP ${response.status})`);
  assert.ok(body.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex")) &&
    body.subarray(0, 64).includes(Buffer.from("webm")), "Expected a WebM header");
  return `HTTP ${response.status}, ${mime || "no content type"}`;
}

async function verifyGitHub() {
  const sha = await probe(`GitHub ${repository}@${ref}`, async () => {
    const commit = await json(`https://api.github.com/repos/${repository}/commits/${encodeURIComponent(ref)}`);
    assert.match(commit?.sha ?? "", /^[a-f0-9]{40}$/);
    return commit.sha;
  });
  if (sha) {
    const url = `https://raw.githubusercontent.com/${repository}/${sha}/public${video}`;
    await probe("GitHub video asset", () => verifyVideo(url, false));
  }
}

const lanes = [
  { lane: "reimbursements", allowed: false, limit: "reserve_floor", maximum: "100000", shortfall: "50000", render: "Reserve floor limits this reservation." },
  { lane: "emergency", allowed: true, limit: "", maximum: "200000", shortfall: "0", render: "[!SUCCESS] PASS" },
];

console.log(`${new Date().toISOString()} | App ${new URL(app).origin} | Onyx treasury v3 and v4`);
await Promise.all([
  probe("Onyx RPC", async () => {
    const { result } = await json(`${rpc}/status`);
    assert.equal(result?.node_info?.network, "onyx-1");
    return `onyx-1 at block ${result.sync_info.latest_block_height}`;
  }),
  ...["3", "4"].flatMap((release) => [
    probe(`Onyx v${release} package`, async () => {
      const path = `${treasury}/v${release}`;
      const metadata = JSON.parse(await query("vm/qpkgmeta_json", path));
      assert.equal(metadata.path, path);
      assert.equal(metadata.status, "live");
      return `live, deployment block ${metadata.height}`;
    }),
    probe(`App v${release} directory`, async () => {
      const directory = await api({ view: "directory", release });
      assert.ok(directory.programs?.some((program) => program.id === "1" && program.release === release),
        "Expected Program #1 in the directory");
    }),
    probe(`App v${release} Program #1`, async () => {
      const { program } = await api({ release, program: "1" });
      assert.equal(program?.release, release);
      assert.equal(program.id, "1");
      assert.equal(program.status, "active");
      return program.title;
    }),
    ...lanes.map(({ lane, allowed, limit, maximum, shortfall }) =>
      probe(`App v${release} ${lane} check`, async () => {
        const amount = "150000";
        const check = await api({ view: "check", release, program: "1", lane, amount });
        assert.equal(check.amount, amount);
        assert.equal(check.allowed, allowed);
        assert.equal(check.bindingConstraint, limit);
        assert.equal(check.maxAllowed, maximum);
        assert.equal(check.shortfall, shortfall);
        return limit || "allowed";
      })),
  ]),
  ...lanes.map(({ lane, render }) => probe(`Onyx v4 ${lane} check`, async () => {
    const result = await query("vm/qrender", `${treasury}/v4:1/check/${lane}/150000`);
    assert.ok(result.includes(render), `Expected the Program #1 check to include "${render}"`);
    return render;
  })),
  verifyReceipt({
    label: "top-up",
    hash: "67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd",
    height: "1562779", amount: "100000", sender: contributor, recipient: custody,
    type: "ProgramFunded", attrs: { funder: contributor, asset: "ugnot" },
  }),
  verifyReceipt({
    label: "reimbursement payout",
    hash: "3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65",
    height: "1562785", amount: "300000", sender: custody, recipient,
    type: "Withdrawn", attrs: { lane: "reimbursements", item: "1", recipient },
  }),
  verifyGitHub(),
  probe("App video", () => verifyVideo(new URL(video, app), true)),
]);
