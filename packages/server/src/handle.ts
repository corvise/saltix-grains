// Usernames (Saltix 21-names): what a grain's owner binds to the grain with `BindHandle` (24-app-studio §2), so that
// `@name` opens the app's chat. Their canonical form, how typed text reads, how wallets write them, and their Borsh,
// byte for byte vectors/handles-v1.json. The numbers (`+0 777 1234`) left with the v15 genesis (2026-10-25): their
// Borsh tag 1 decodes as nothing on chain, and typed text of their form reads as no handle. And where a name leads
// (67-sites §3): one name is both, `@anna` whoever holds it and `anna.salt` what stands at it — `saltHost`, an app's
// address and the link that carries it (`appAddress`, `appLink`), what a link passes on to the app (`startOk`).
import { Writer } from "./bytes.js";

/** A name: `@anna_k`, 1–32 of `a-z 0-9 _`, a letter first, no `__`, not ending in `_`. */
export type Handle = { name: string };

const NAME_MAX = 32;

/** Why `h` is not a canonical handle (`"name"`), or null. Reserved names are the mint's to refuse. */
export function handleProblem(h: Handle): "name" | null {
  const n = h.name;
  const ok = typeof n === "string" && n.length >= 1 && n.length <= NAME_MAX && /^[a-z][a-z0-9_]*$/.test(n) && !n.includes("__") && !n.endsWith("_");
  return ok ? null : "name";
}

/**
 * What a person typed, as a handle, or null (Saltix `Handle::parse`): a name, `@` optional and lowercased, white space
 * around it dropped. A number's old form (`+0 777 1234`) and bare digits read as nothing.
 */
export function parseHandle(typed: string): Handle | null {
  const text = typed.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
  const handle: Handle = { name: (text.startsWith("@") ? text.slice(1) : text).replace(/[A-Z]/g, (c) => c.toLowerCase()) };
  return handleProblem(handle) === null ? handle : null;
}

/**
 * Whether `slug` names an app: a name of the network — an app's slug is its name on the Salarium chain, which people
 * open at its address (`appAddress`) — or a slug of the registry's form before it (3 to 32 of `a-z`, `0-9` and `-`),
 * which the formats of the network before carry until they move. The one rule every module that reads a slug goes by;
 * the page's own (`@saltix/grain`'s `slugLink`, which imports nothing) is held to it by a test.
 */
export function slugOk(slug: unknown): slug is string {
  return typeof slug === "string" && (/^[a-z0-9][a-z0-9-]{2,31}$/.test(slug) || handleProblem({ name: slug }) === null);
}

/**
 * A name as a person types it where one is asked for (67-sites §3: what is typed is read more widely than what is
 * written): beside the name itself, the two forms a name is shown in are read, in any case — `@name`, and the name's
 * address `name.salt`, whose `-` is the `_` it stands for. Any other text comes back as it was typed, the name itself
 * among it: what it is, or why it is none, is its reader's to say.
 */
export function typedName(text: string): string {
  const typed = text.trim().toLowerCase();
  const name = typed.startsWith("@") ? typed.slice(1) : typed.endsWith(".salt") ? typed.slice(0, -".salt".length).replaceAll("-", "_") : null;
  return name !== null && handleProblem({ name }) === null ? name : text;
}

/** What a slug's refusal says of its form. */
export const SLUG_FORM = "a name of the network (1 to 32 of a-z, 0-9 and _, a letter first), or 3 to 32 of [a-z0-9-]";

/** How wallets write it: `@anna`. */
export const displayHandle = (h: Handle): string => `@${h.name}`;

/**
 * The address of what stands at a name — a site, or an app —, as Saltix's browser takes it: `my-shop.salt` of `my_shop`
 * (67-sites §3, vectors/sites-v1.json). A name holds no `-`, so the two are one to one. One name is both: `@anna` says
 * whose it is, `anna.salt` where to go.
 */
export const saltHost = (name: string): string => `${name.replaceAll("_", "-")}.salt`;

/** Whether `start` is what an app's link passes on to the app (12-grains §4; `grain_info.start`): 1 to 64 of
 *  `[A-Za-z0-9_-]`. The one rule of it for an address, a notification and a card's action. */
export const startOk = (start: string): boolean => /^[A-Za-z0-9_-]{1,64}$/.test(start);

/**
 * The address of the app `name`, as a person reads, types and copies it (67-sites §3): `chess.salt`, `my-shop.salt` of
 * `my_shop`, and with `start` `chess.salt?start=room-7`, which opens the app with it; a site's first page stands at the
 * same address. **An app is written for a person
 * this one way** — in a chat's text, a card, a letter, a log a person reads —: `@chess` says an account, whoever holds
 * the name. Saltix opens it from its browser's field, its Apps section and a chat; anywhere else a person taps
 * `appLink`. The page's own (`@saltix/grain`'s `appAddress`, which imports nothing) is held to it by a test.
 */
export function appAddress(name: string, start?: string): string {
  if (handleProblem({ name }) !== null) throw new TypeError("name: a name of the network (1 to 32 of a-z, 0-9 and _, a letter first, no __ and no _ at the end)");
  if (start !== undefined && !startOk(start)) throw new TypeError("start: 1 to 64 of [A-Za-z0-9_-]");
  return saltHost(name) + (start === undefined ? "" : `?start=${start}`);
}

/**
 * The link that carries the app's address to a person wherever they read it — a page of the internet, a post, a letter
 * (67-sites §3.1, vectors/address-links-v1.json): `https://saltix.io/open#chess.salt`. Where Saltix is, it opens the
 * app, taken by the system itself or handed over by the page; where it is not, that page of Saltix's site shows the
 * address and says where Saltix is had. The address stands after the `#`, which a browser sends to no server. A link's
 * own text is the address.
 */
export const appLink = (name: string, start?: string): string => `https://saltix.io/open#${appAddress(name, start)}`;

/**
 * An app as it is written for a person, whatever its slug (67-sites §3): by its address, `chess.salt`; one of the
 * registry's form before, whose slug is no name and stands at no address, by its link, `salt:grain/chess-bot`. What the
 * SDK's own words say an app by — a command's answer, a refusal, a page it writes —, and never `@chess`, which says whose
 * the name is.
 */
export const appWritten = (slug: string): string => (handleProblem({ name: slug }) === null ? saltHost(slug) : `salt:grain/${slug}`);

/** Borsh of a handle: tag 0 Name(String), the only kind there is. */
export function writeHandle(w: Writer, h: Handle): Writer {
  return w.u8(0).string(h.name);
}

export const encodeHandle = (h: Handle): Uint8Array => writeHandle(new Writer(), h).done();
