/**
 * `@saltix/grain-server`: the server side of a grain (Saltix 12-grains, 22-grain-chats, 24-app-studio: docs/protocol/)
 * — check sign-ins, make and sign invoices, find their payments on chain, sign the manifest and the Connect profile
 * (19-connect §11), the registry's calls,
 * write to users through the relays (frames and notifications), and talk with them in the grain's chat
 * (`ChatServer`, from a developer key alone), its team included: errors reach the team in the app's console. Byte for
 * byte the node's formats (vectors/grains-v1.json, vectors/grain-chats-v1.json, vectors/handles-v1.json,
 * vectors/connect-profiles-v1.json, vectors/server-pairing-v3.json, vectors/images-v1.json). A server pairs its key with
 * its app by a QR code (`pairing.ts`, `grain pair`: the owner scans, compares the code and confirms; no secret travels)
 * and finds it with `appKeyFromEnvironment`; a sealed app's bundle and
 * icon go into the network itself (`named.ts`: the checks, `bundle-upload.ts`: the server key's statement, `blobs.ts`:
 * `putBundle`, `putIcon`, `getBlob`). It finds the network's relays when it runs, never from a list it carries (41-transport
 * §18.5, §18.7: the chain's own client looks, hosted by `reachChain` over a directory of the relays found, `found.ts`; a
 * relay's ticket a person hands over is read by that client too). `@saltix/grain-server/web` holds the parts that run
 * in a web page too.
 */
export * from "./bytes.js";
export * from "./address.js";
export * from "./keys.js";
export * from "./manifest.js";
export * from "./login.js";
export * from "./invoice.js";
export * from "./node.js";
export * from "./tx.js";
export * from "./registry.js";
export * from "./handle.js";
export * from "./keylog.js";
export * from "./profile.js";
export * from "./profile-link.js";
export * from "./account-profile.js";
export * from "./sponsor.js";
export * from "./notification.js";
export * from "./records.js";
export * from "./managed.js";
export * from "./seal.js";
export * from "./person-keys.js";
export * from "./relay.js";
export * from "./file.js";
export * from "./member.js";
export * from "./members.js";
export * from "./stats.js";
export * from "./publish.js";
export * from "./publish-link.js";
export * from "./proposals.js";
export * from "./chat.js";
export * from "./upload.js";
export * from "./pipe.js";
export * from "./named.js";
export * from "./bundle-upload.js";
export * from "./blobs.js";
export * from "./chat-card.js";
export * from "./card-standard.js";
export * from "./card-lint.js";
export * from "./chat-store.js";
export * from "./report.js";
export * from "./app-key.js";
export * from "./key-file.js";
export * from "./pairing.js";
export * from "./tickets.js";
export * from "./entry.js";
export * from "./endpoints.js";
export * from "./network.js";
export * from "./chain.js";
export * from "./account-calls.js";
export * from "./names.js";
export * from "./zones.js";
export * from "./apps.js";
export * from "./documents.js";
export * from "./chat-server.js";
export * from "./agent.js";
export * from "./chat-user.js";
export * from "./sign-in.js";
