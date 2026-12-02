// A relay's gateway for the command line's tests: an HTTPS server with a self-signed certificate answering POST /rpc,
// as a relay's client port does, pinned by that certificate's SHA-256. What it answers is the test's (`state.answer`),
// else the old registry's wallet interface from `state`.
import { createServer } from "node:https";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scratch } from "../../../scripts/scratch.mjs";

export const GENESIS = "5a".repeat(32);

function hasOpenssl() {
  try {
    execFileSync("openssl", ["version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}
export const tls = { skip: !hasOpenssl() && "no openssl" };

/** A relay's gateway: the wallet interface from `state` over TLS with a certificate of its own, and what it was asked. */
export async function gateway(state) {
  const dir = scratch("grain-gateway-");
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-days", "1", "-subj", "/CN=relay",
    "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "pipe" });
  const pin = createHash("sha256").update(execFileSync("openssl", ["x509", "-in", join(dir, "cert.pem"), "-outform", "DER"])).digest("hex");
  const asked = [];
  const https = createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, (req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { method, params } = JSON.parse(body);
      asked.push({ path: `${req.method} ${req.url}`, method, params });
      const answer = state.answer?.(method, params);
      if (answer) return res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, ...answer }));
      const result = {
        node_status: { network: "devnet", genesis: GENESIS, slot: 1000, beacon: { height: 1, hash: "b1" } },
        account_get: { nonce: 4, salt: String(state.salt ?? 200_000_000_000n), work: "0", channels: [], controller: null, shard: "" },
        grain_get: { grain: state.grain ?? null, deposit: "10000000000" },
        relay_list: { relays: state.relays ?? [] },
        transaction_submit: { id: "ab".repeat(32) },
        faucet_request: { id: "fa".repeat(32), amount: "100000000000", work: { id: "fb".repeat(32), amount: "500000000" } },
      }[method];
      if (method === "faucet_request") state.salt = (state.salt ?? 0n) + 100_000_000_000n;
      res.end(JSON.stringify(result === undefined
        ? { jsonrpc: "2.0", id: 1, error: { code: -32601, message: "not served here" } }
        : { jsonrpc: "2.0", id: 1, result }));
    });
  });
  await new Promise((r) => https.listen(0, "127.0.0.1", r));
  const url = `wss://127.0.0.1:${https.address().port}/`;
  return { url, pin, relay: `${url}#${pin}`, asked, state, close: () => https.close() };
}

