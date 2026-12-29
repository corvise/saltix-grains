/**
 * `@saltix/connect`: "Sign in with Saltix" for websites and DApps (Saltix 19-connect §2–§5, §13). The page's side of
 * Saltix Connect — the session's keys, the link slot through relays the page reaches, the offer as a QR code and a link,
 * the grant's checks (the account's key event log included), the connection kept for 30 days — with the button and the
 * dialog of the standard. Framework-free, for the browser. A port of Saltix's explorer's tested Connect code, byte for
 * byte vectors/connect-v1.json; docs/protocol/connect.md is the protocol it follows. A site's own Connect profile is signed once by its operator with
 * `grain connect-profile` (the server SDK's `signProfile`), never in a page; `readSiteProfile` checks it as a wallet does.
 * Two modes (§15): the page's own, where the page makes the keys and checks the grant, and the server-held, where the
 * site's server does both and the page is its courier (`createConnect({server})`, `courier.ts` the wire between them;
 * `@saltix/connect/server` is the server's side, for Node, and never part of this bundle).
 * And the visitor's key on other EVM networks (Saltix 70-evm-for-apps §10): `connectEvm`, the wallet behind the provider a
 * mini-app has, each request by a code of its own (`ask.ts`); a site may use either, or both.
 */
export * from "./client.js";
export * from "./courier.js";
export * from "./button.js";
export * from "./dialog.js";
export * from "./words.js";
export { MARK_PATH } from "./mark.js";
export * from "./offer.js";
export * from "./grant.js";
export * from "./seal.js";
export * from "./relay.js";
export * from "./session.js";
export * from "./evm.js";
export * from "./ask.js";
export * from "./pagekey.js";
export * from "./slot.js";
export * from "./store.js";
export * from "./verify.js";
export * from "./node.js";
export * from "./qr.js";
export * from "./site.js";
export { b64url, fromB64url, fromB64Loose } from "./codec.js";
