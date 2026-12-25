// A stand-in relay behind a certificate of its own, for the tests that hold a connection to its pin: made by the
// system's openssl, in a directory removed with the test file's others.
import { createServer } from "node:https";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scratch } from "../../../scripts/scratch.mjs";

export function hasOpenssl() {
  try {
    execFileSync("openssl", ["version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

/** `promise`, or a failure naming `what` it waited for once `ms` pass. */
export function within(ms, promise, what) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`waited ${ms} ms for ${what}`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** A relay behind a self-signed certificate that `handle`s each request: its pinned endpoint, its server — for
 *  whatever else a test has it take — and how many sockets it has open. */
export async function tlsRelay(handle) {
  const dir = scratch("relay-tls-");
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-days", "1", "-subj", "/CN=relay",
    "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "pipe" });
  const pin = createHash("sha256").update(execFileSync("openssl", ["x509", "-in", join(dir, "cert.pem"), "-outform", "DER"])).digest("hex");
  const https = createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, handle);
  let open = 0;
  https.on("secureConnection", (socket) => { open++; socket.on("close", () => open--); });
  await new Promise((r) => https.listen(0, "127.0.0.1", r));
  return {
    endpoint: { url: `wss://127.0.0.1:${https.address().port}/`, cert_sha256: pin },
    server: https,
    open: () => open,
    close: () => { https.closeAllConnections?.(); https.close(); },
  };
}
