/**
 * The new chain's client for apps (specs/58-node-interface.md; specs/51-execution.md §15.4). A node's answers are
 * checked by the chain's own code, in WebAssembly — the crate salarium-client —, so that an app and a node never judge
 * one answer two ways:
 *
 * ```ts
 * import { readFile } from "node:fs/promises";
 * import { Chain, Node, load, wasmUrl } from "@salarium/client";
 *
 * const module = await load(await readFile(wasmUrl));
 * const chain = Chain.open({ module, node: new Node("http://127.0.0.1:30340/"), genesis: await readFile("genesis.bin") });
 * await chain.sync();
 * const account = await chain.account("dsalt1…");
 * ```
 */
export { Chain } from "./chain.js";
export type { AppOptions, ChainOptions, PastOptions, WaitOptions } from "./chain.js";
export { ARCHIVE_PIECE, Light, addressOf, bundleEntries, clockDay, dataBegin, dataHead, dataEnvelope, dataEnvelopeOpen, dataEnvelopeTold, dataHandover, dataHandovers, dataLink, dataKeys, dataNext, dataWords, filePiece, filePinMessage, filePinSigned, fileRoot, hexOf, keyOf, ownOf, packageOf, pairCode, pairJoin, pairJudge, pairOpen, pairScan, pairSecret, pairWord, readAddress, readPackage, siteAddress, siteHeaders, siteMark, sitePages, siteTable, siteType, siteUnder, tokenOf, wayBackOpen, wayBackPassword, wayBackPasswordMade, wayBackSeal, wayBackSign, wayBackSigner, wayBackTold, } from "./light.js";
export { Refused, load, wasmUrl } from "./module.js";
export type { Answer, Module } from "./module.js";
export { Node, NodeError, REQUEST_MS } from "./node.js";
export type { Fetcher } from "./node.js";
export { ANSWER_MAX, Relay, base64, fromBase64 } from "./relay.js";
export type { RelayFetcher } from "./relay.js";
export { Turns } from "./turns.js";
export type { Beyond, FoundPlace, Place, Reader, TurnEvent, TurnsOptions } from "./turns.js";
export type * from "./types.js";
