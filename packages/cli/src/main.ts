#!/usr/bin/env node
// The grain command line (Saltix 12-grains §10).
import { existsSync, mkdirSync, writeFileSync, readFileSync, copyFileSync } from "node:fs";
import { join, basename, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { siteAddress } from "@salarium/client";
import {
  AppKey, ChainRelayRefused, EXIT_CONFIG, appWritten, chainModule, chainWords, handleProblem, isChatOnly, verifyManifest, grainGet, grainQuote, parseHandle, nodeCall, checkGrainProfile, profileText,
  saltHost, supportKind, type GrainCall, type Manifest,
} from "@saltix/grain-server";
import { MANIFEST_FILE, KEY_FILE, initNames, readManifest, readKey, newKey, lint, signedFor, publicKeyOf, ownerOf } from "./project.js";
import QRCode from "qrcode";
import { type Reach, reachOf, refuseKeyFileOn, retireCall, show, salt, type Sent, type Signing } from "./registry.js";
import { type Signer, addressOf, ownerLine, signerFor } from "./owner.js";
import { SETTLE_MS, sendSettled } from "./send.js";
import { LANDS_IN, type WaitOut, Waiting, rewriteLine } from "./wait.js";
import {
  APP_KEY_ENV, APP_KEY_FILE, accessCall, bindCall, configureCall, describeAppKey, handleGet, inSaltix, membersOf, profileHeld, rateCall, readAppKey,
  serverKeyArgOf, unchanged, unchangedWords, waitForRegistry, writeAppKey,
} from "./studio.js";
import { type VersionStatus, networkVersion } from "./versions.js";
import {
  FaucetRefusal, type FaucetTerms, GRANTS_MAX, type PublishGoal, WAIT_INSIDE_S, clockAfter, faucetTerms, grantAddress, granted, grantsNeeded, grantsWords, publishGoal, requestGrant, saltOf,
  spanWords, waitForSalt,
} from "./faucet.js";
import { DEV_HOST, serve, linkFor, simulatorFor } from "./dev.js";
import { runCheck } from "./check.js";
import { lintPages } from "./pages.js";
import { SPONSOR_KEY_FILE, channel, parseWork, sponsorStatus } from "./sponsor.js";
import { CONNECT_FILE, lintConnect, lintIcon, lintPermissionsUse, placeholderLinks, readConnectFile, templateTexts } from "./connect.js";
import { clearCall, profileCall, profileLinkFor, servedSiteRevision, siteProfile, waitForProfile, wellKnownOf } from "./profile.js";
import { contactOf, holderConsent, ownerAccountOf, supportFor, withSupport } from "./support.js";
import { filesUnder, makeBundle, sealed, secretsUnder } from "./bundle.js";
import * as template from "./template.js";
import * as chatTemplate from "./chat-template.js";
import { CERT_FILE, CHAT_DOCUMENT_FILE, CHAT_SPEC_FILE, SERVER_KEY_FILE, issueCert, lintChatSpec, readCert, readChatSpec, signedChatDocument } from "./chat.js";
import { UsageError, helpFor, parse } from "./args.js";
import { DevLog, endOnSignals, reasonOf } from "./devlog.js";
import { deliver, pair } from "./pair.js";
import { DOCTOR_EXIT, chainKeyState, doctor, keyState, projectKind, settled, type KeyState } from "./status.js";
import {
  type SentRecord, accessDecided, forgetSent, placeholderHosted, recordOf, recordSent,
} from "./publish-flow.js";
import { type Fit, IconError, parseColour, runIcon } from "./icon.js";
import { accessRun, appNameOf, configureRun, doctorRun, draftApp, faucetRun, fundRun, lintApp, publishRun, retireRun, showRun } from "./app-publish.js";
import { ensureGitignore, gitignoreOk } from "./pair.js";
import { lintEvm } from "./evm.js";
import { SITE_PROFILE, lintSite, siteAgentsMd, siteAlone, siteFiles, siteReadme } from "./site.js";
import { keepReached, reachFor, relayWords } from "./reach.js";

const HELP = `grain — make, serve, check, sign, register and retire grains (Saltix 12-grains)

  grain help [command]                     this, or one command's part of it (also: grain <command> --help)
  grain init [dir] [--slug S] [--name N] [--name-ru N] [--chat | --sign-in | --site]
                                           a new grain: grain.json (its page sealed), connect.json (rewrite it for
                                           the app), owner.key, public/ (a page that works on its own; --sign-in a
                                           page for some people only, which checks first and renders after); --chat
                                           a chat-only one (no page: grain.json, connect.json and chat.json), and in
                                           a page's project the program that answers its chat, beside the page;
                                           --site a site, three pages opened in Saltix's browser at the name's own
                                           address (my_shop at my-shop.salt), with no domain and no server; each
                                           with a package.json whose npm install links the grain command. --name is
                                           the app's English name (the slug when not given), --name-ru its Russian
                                           one; a --name in Cyrillic alone is taken as the Russian name, and said
  grain dev [--port 8090] [--host 127.0.0.1] [--app-key F] [--check [--tap]]
                                           serve public/ with the manifest signed for this computer until Ctrl-C
                                           (a coding agent: in the background, or --check), on this computer only
                                           (the Android emulator reaches it at 10.0.2.2, the host's loopback;
                                           --host 0.0.0.0 for a phone on the same network), and the
                                           simulator: your page framed as Saltix frames it, with the wallet's
                                           controls, at the Galaxy Z Fold's 475x751, 704x932 and 932x704, held
                                           to Saltix's rules; a development registry (the team, members) at
                                           /api/dev/rpc for your server, of the developer key's network and
                                           naming its key with --app-key (or SALTIX_APP_KEY). --check drives the
                                           simulator in headless Chrome (Chrome, Chromium or Edge here, or
                                           CHROME_PATH) and exits: the Connect sheet, the page loading without
                                           errors, and at every size in both themes nothing tappable under the
                                           wallet's controls and no sideways scroll; --tap then taps each button
                                           once, and those a tap brings up (at most 30 in all, never a link: an
                                           exception or a request Saltix refuses is an error, a tap that changes
                                           nothing a warning; the page never leaves, and no payment is made);
                                           screenshots and report.json in
                                           .grain/check/; exit 1 when something is wrong
  grain lint [--manifest grain.json]       what stops the manifest and connect.json (the Connect profile), the
                                           icon file, and warnings: public/ (a top bar under the wallet's
                                           controls), placeholders, permissions nothing uses, a site's links that
                                           lead to no file and what it may not load; then the network's
                                           own word, with nothing of the network asked: the app's package made
                                           and checked by the chain's code, as every node that keeps it checks
                                           one; and its last line, where the last grain publish from here left it
                                           and what is left (public/ or grain.json changed since v1: grain publish
                                           sets v2; connect.json still grain init's words), in grain doctor's words
  grain draft [--out .grain/draft] [--json] the app as it stands, to show somebody before it is published: the very
                                           package grain publish would bring, in files — manifest, bundle.zip and
                                           icon.png —, checked as lint checks it. It needs no key, no name and no
                                           connection, and publishes nothing. An agent on its owner's computer
                                           shows them in Saltix; a sealed app's only (a page in public/). With
                                           --json, {"name", "size", "dir", "files"} for a program to read
  grain icon <picture> --out icon.png [--fit crop|contain|mark] [--background #rrggbb] [--preview F]
                                           a 512x512 icon to Saltix's standard from any PNG or JPEG: opaque, sRGB,
                                           no metadata, at most 64 KiB (a palette when that is what fits); crop
                                           covers the square, contain shows it whole, mark fits a logo inside the
                                           keyline circle (the default for a picture with transparency); written
                                           to the project's icon.png, grain.json's "icon" names it. Prints its
                                           hash first, the checks, and a preview (.grain/icon-preview.png: the
                                           rounded-square mask at 24, 40, 56 and 96 dp, dark and light)
  grain icon --monogram L [--background #rrggbb] [--out icon.png]
                                           an icon to the same standard with no picture: one or two letters or
                                           digits (A-Z, 0-9) drawn bold inside the keyline circle on a colour
                                           (--background, else one the slug picks), the ink white or dark by
                                           contrast; written to icon.png unless --out, and named in grain.json
  grain icon <icon.png>                    check an icon as wallets do and print its hash; 256x256 is taken with
                                           a warning (also: grain icon --fix <picture> <icon.png>)
  grain sign [--out signed.json]           the signed manifest, for /.well-known/saltix-grain (a page at your own
                                           https origin; grain init's placeholder origin is refused)
  grain bundle [--sources URL[,URL]] [--start index.html] [--connect O[,O]] [--out bundle.zip] [--dir .]
                                           seal public/ into one ZIP; grain.json names its hash and size (grain
                                           publish does this itself; --sources only for hosts of your own)
  grain publish [--key F] [--days N] [--no-buy] [--timeout S] [--no-wait] [--code]
                                           put the app, or its next version, into the Salarium network, with no
                                           server and no hosting: public/ is sealed into a bundle, the package is
                                           made and checked by the chain's own code, and the network keeps it on
                                           its nodes, paid for by the day, so that nobody can switch it off. The
                                           app's name is grain.json's slug (people open it at its address,
                                           my-shop.salt for my_shop). The name's record is set by the account
                                           that holds the name. An app made in its owner's Saltix (Apps → Create →
                                           Mini-app) is that account's: this computer, paired with it
                                           (grain pair), proposes the version in the app's chat in the owner's
                                           Saltix — a card with Review and approve —, and by a QR code only
                                           where that chat has not reached this computer's key yet (--code
                                           asks for the code whatever the chat could carry). The owner checks
                                           what Saltix shows and confirms, and the command goes on once the
                                           record carries the package — it waits with no end, the proposal made
                                           anew every 30 minutes (--no-wait: it proposes and exits 75; run it
                                           again once confirmed). Or a key file owns the name: a first
                                           publish only when --key names it (grain init's owner.key; grain faucet
                                           gives it test SALT), an update by itself; a free name is bought then
                                           (10 SALT for 8 characters or more; --no-buy refuses to), and the
                                           keeping paid, 30 days unless --days says more, what the record already
                                           holds counted. Either way the bytes are then brought to the nodes that
                                           keep them, with the app's documents, and the app is opened back through
                                           another relay as a phone opens it. Run again, it goes on where the chain
                                           stands and pays nothing twice; with nothing changed it says so and sends
                                           nothing. It waits for the keepers up to --timeout seconds (240). Exit
                                           0: published; 1: something to do, said; 75: only the network, or the
                                           owner's Saltix, is waited for (run it again, or grain show)
  grain fund [--slug S] [--days N] [--key F]
                                           pay for an app's keeping N days more (30 unless told): the project's
                                           app, or any name's — anyone may pay for any app, which is why nobody
                                           switches one off. The key file's account pays (owner.key unless --key
                                           names another) what the chain says the days cost, what the app's record
                                           holds counted; the app, its owner and its version stay as they are.
                                           Exit 0: paid, or nothing to pay; 1: something to do; 75: only the
                                           network is waited for
  grain retire [--slug S] [--release] [--key F]
                                           take an app off the network: the project's app, or S. Its record names
                                           no package from then — nobody opens it, and the nodes keep it no more —,
                                           and the name stays the key file's account's with what its record holds of
                                           the keeping, for its next app (grain publish puts one under it again).
                                           --release gives the name up too: anyone may buy it once its cooldown is
                                           past, and what its record holds goes to the network. Signed by the key
                                           file that owns the name (owner.key unless --key names another); an app its
                                           owner made in Saltix is taken off there (the app's page: Danger zone →
                                           Delete for good). A test's app is taken off once the test is done. Exit
                                           0: taken off, or nothing to take off; 1: something to do. With --node, a
                                           registry of your own: the slug closed for good, its deposit back 30 days
                                           later
  grain show [--slug S] [--json]           what the chain holds of a name, the project's or S, each fact proven by
                                           the chain's own client: its owner, its app's version and package, the
                                           day its keeping is paid through and what 30 days more cost, and how
                                           many of its keepers hold its bytes; of a free name, what buying it
                                           takes. --json: the same as an object, and nothing else
  grain profile [--profile connect.json] [--key F | --wallet] [--no-wait] [--clear]
                                           set the grain's Connect profile, what Saltix shows before anyone signs
                                           in: a QR code for the owner's Saltix, or the key file that owns the app
                                           (revision: the registry's + 1); grain init's own words are refused;
                                           --clear removes it
  grain support [<contact> | --clear] [--consent F] [--profile connect.json]
                                           who answers the app's users: connect.json's support contact, which grain
                                           profile then sets. An https:// link, a mailto: address, a username (@name;
                                           one bound to the app opens its chat, where its program answers) or, from
                                           protocol version 9, a Saltix address: the owner's own, or one whose holder
                                           consents (--consent F, the consent it signed, or its key in
                                           SALTIX_SUPPORT_KEY, which signs it here and never leaves). Without a
                                           contact it says which one connect.json names
  grain support consent [--slug S] [--owner A] [--out support-consent.json]
                                           the holder's side: the consent of the address whose key is in
                                           SALTIX_SUPPORT_KEY to answer for the app S (grain.json's) of its owner (the
                                           registry's, or A), written to the file the owner's grain support takes
  grain connect-profile --origin URL --name N --category C --key site.key [--profile F] [--revision N] [--out F]
                        [--offline]        a website's Connect profile signed by its operator's key file (or a
                                           device's of the account --owner names), written where the site serves
                                           it (--out .well-known/salarium-connect); its revision goes above the one
                                           the site serves now and the file before (--offline: the file only).
                                           Of a site of the network (https://my-shop.salt) it is a file of
                                           public/, and nobody is asked
  grain chat-spec [--spec chat.json] [--cert cert.json] [--out chat.signed.json]
                                           lint the chat spec and sign it with the owner key: the document to serve
                                           at /.well-known/saltix-grain-chat ({spec, cert} with --cert)
  grain cert init                          a server key (server.key): it signs the chat's messages, invoices and
                                           notifications on your server
  grain cert [--server server.key | --server-key HEX] [--days 30] [--out cert.json]
                                           the owner key certifies the server key for the grain (31 days at most
                                           for chats: issue a new one before it ends)
  grain configure [--slug S] --server KEY [--server KEY…] [--category C] [--key owner.key]
                                           name the app's server keys (at most 4) and its category: what is named
                                           replaces what stood. KEY is a server's key file on this computer
                                           (server.key), or the word a server elsewhere gave for this app,
                                           <its key>:<its proof>. --revoke-all names none: nothing speaks for the
                                           app but its package. Signed by the key the app's package names for
                                           its documents (grain.json's app_key: the key file that published it)
  grain access [--slug S] --public|--private [--member ADDRESS:ROLES…] [--key owner.key]
                                           who may use the app: anyone, or its owner and members (roles user,
                                           developer, viewer joined by +; at most 64); what is said replaces what
                                           stood. Signed as grain configure is
  grain rate --slug S --score 1-5 [--review TEXT] --key rater.key
                                           rate someone else's grain (0 withdraws your rating); public, by account
  grain bind --handle @name --slug S       (or --clear) point a username you hold at your grain: @name opens
                                           its chat
  grain pair [--app S] [--owner ADDRESS] [--genesis HEX16] [--name N] [--new] [--no-wait] [--timeout S]
                                           pair this computer's server with its app in the owner's Saltix by a QR
                                           code: the key is made here and never leaves it (.grain/pair.key, then
                                           app.key, owner-only, and app.json). The app's page in Saltix shows the
                                           command with its three public fields: the app's name, the owner's
                                           address and the network's genesis (its first 8 bytes); a project paired
                                           once keeps them, and the owner is read from the name's record, so
                                           grain pair alone does in the app's project. An app is paired once it
                                           exists: a name that carries none says to create it first (in Saltix,
                                           or grain publish). It signs the key's word for the app — what the
                                           chain's own client says a server key signs —, shows the offer (a QR
                                           code, .grain/pair.html, the link, a 6-digit code to compare) and
                                           watches the app's documents until the owner's Saltix names the key,
                                           renewing the offer when it expires; then it writes app.key and
                                           app.json, and grain.json takes the app's own name, description and
                                           icon where the project has none (its owner gave them in Saltix).
                                           Last, the key greets the network — it registers at a relay as the
                                           app's server —, so that the owner's Saltix reaches it in the app's
                                           chat, where grain publish proposes each version; run again in a
                                           paired project, it says so and greets all the same.
                                           No key, token or address is ever pasted: the owner scans,
                                           compares the code and confirms. --name names this server on the
                                           owner's screen (the host name unless told); --new pairs a new key (to
                                           rotate it); --no-wait shows the offer and returns; --timeout stops
                                           waiting after S seconds (unless told, it waits until the key is named).
                                           An offer reaches its owner's Saltix by its link, opened on the phone
                                           that runs Saltix (sent as text: a phone cannot scan a picture it
                                           shows itself); by its QR code, scanned from another screen; or in
                                           the app's chat, below
  grain pair --deliver LINK                in the project of a computer already paired with the app: put another
                                           computer's offer (the salt:grain-pair?o=… link its grain pair shows)
                                           before the app's owner in the app's chat, as a card with Review and
                                           connect (Saltix 0.4.25 or later) — nothing to scan, no link to open;
                                           the owner compares the code and confirms, and the other computer's
                                           grain pair finishes by itself. The way of every key after an app's
                                           first; this computer's own key is not touched
  grain status [--json]                    whether this project's server is paired with its app (paired, waiting,
                                           unpaired, revoked, replaced, unregistered, other_network; a page
                                           alone a key file here publishes: not_needed; one its owner made in
                                           Saltix: unpaired until this computer is paired) and the command to
                                           run next; exit 0 when paired or not_needed. A key made elsewhere and carried into app.key still works,
                                           with a warning to pair a server in its place. With --node, of a
                                           registry of your own, by its record
  grain doctor [--json]                    where the project stands on the Salarium network, and the exact next
                                           step: the project and .gitignore, the package as the chain's own code
                                           makes and checks it, the key file and its account, then what the chain
                                           holds of the app's name, each fact proven — free (the name's price, 30
                                           days of keeping, what the account holds), another account's, this
                                           account's with no app or with an earlier package, its paid days (a
                                           week or fewer left is something to do: grain fund), how many of its
                                           keepers hold its bytes. Exit 0: nothing left to do; 1:
                                           something to do (next: says what); 75: nothing to do but wait for the
                                           network (ask again in a minute). With --node, of a network of your
                                           own, it is the registry's doctor: the key, the chat spec, the
                                           dependencies, a page's bundle and where its publish stands there
  Every command run in an app's project logs its steps to .grain/log.jsonl: codes and timings, never a key, an
    address or anything typed (SALTIX_GRAIN_LOG=off turns it off).
  grain app-key [--file F] [--offline]     a developer key's public parts (from SALTIX_APP_KEY, --file or stdin),
                                           and whether its network's registry names it; never the secret
  grain app-key make --slug S [--server server.key] [--out app.key]
                                           a developer key for a server key file, written owner-only (test networks)
  The registry's commands (profile, bind, rate, app-key, sponsor, and support for a username or an
    address) ask a part of the network that is being moved onto the Salarium chain: profiles, usernames,
    ratings. On the release's network each says so, and makes or signs nothing; with --node, of a network of
    your own, they do what is said here.
  The owner's calls (profile, configure, access, bind) are signed in the owner's Saltix by default: a QR
    code, or the tool says what to do in Saltix (My apps) and waits for the registry (--timeout seconds, 600). A key
    file signs only when --key names it, or for an app (a username) whose owner the registry names as that key file's
    account; --wallet always asks Saltix. The account that owns what the call makes is said before anything is signed.
    A call that would change nothing the registry holds says "nothing to change" and sends nothing (exit 0).
    A call signed with a key file returns once it landed and the registry holds it (about 1.5 to 2.5 minutes on the
    test network, saying what it waits for meanwhile; it gives up after 6), so the next one is built above it: its
    nonce, a profile's revision; one the pool refuses for the account's earlier call still pending is built again once
    that landed. --no-wait returns once the pool took it: a coding agent runs these in the background, with a timeout
    of 10 minutes or more, or with --no-wait and then grain doctor until it says the call landed.

  grain sponsor init                       a sponsor key (sponsor.key): its account pays relays for your users
  grain sponsor                            the sponsor's account, WORK, channels and the exchanges to open one with
  grain sponsor open --exchange C --amount W   a channel with pool C's exchange, W WORK deposited
  grain sponsor top-up --exchange C --amount W
  grain sponsor close --exchange C         the deposit returns after the claim window

  grain faucet [--key owner.key | --address A] [--wait]
                                           test SALT for the key file's account or an address, from the test
                                           network's faucet: 100 SALT an address in an hour, and ten grants an
                                           hour for one computer's network; --wait until a block took the grant

  --manifest F   the manifest (grain.json); --key F   a key file (owner.key): the owner's calls only when named;
                 a key kept in a keychain or a secrets manager comes through a descriptor, --key <(command) or
                 --key /dev/fd/3, and is never written to a disk
  --relay R      a relay to reach the Salarium chain through in place of the release's: one you name, pinned by its
                 certificate's SHA-256 H (wss://host:30335/#H; repeat it), or an access code — a relay's ticket
                 (SALARIUM-RELAY:…; Saltix shows one in its network settings) — where a network blocks the release's
                 relays: given once, its relay is kept with the project. One that cannot be a relay exits with 78
  --node URL     a command of the registry goes to a node of your own that holds one, by its wallet interface (plain
                 HTTP): the development registry grain dev serves. Never with --relay
  --genesis H    refuse a node of another network; --fee N   base units of SALT; --valid-for N   slots (600)
  --slug S, --app S   an app's name of the network: the name itself, or as it is shown — @name, or the app's
                 address name.salt (my-shop.salt is my_shop)
  A flag's value is the word after it, or comes after = in the same word; a flag a command does not take is refused.
  grain --version says which version of the tool this is.
`;

function text(flags: Map<string, string | true>, name: string, fallback?: string): string {
  const v = flags.get(name);
  if (typeof v === "string") return v;
  if (fallback !== undefined) return fallback;
  throw new Error(`--${name} is needed`);
}

function signing(flags: Map<string, string | true>, reach: Reach): Signing {
  const fee = flags.get("fee");
  return {
    node: reach.node,
    genesis: typeof flags.get("genesis") === "string" ? (flags.get("genesis") as string) : undefined,
    fee: typeof fee === "string" ? BigInt(fee) : undefined,
    validFor: Number(text(flags, "valid-for", "600")),
  };
}

/** Who signs an owner's call about `what` (an app, or a username), whose owner the registry names (`owner`): a key file
 *  only when --key names it or it is that owner's, else the owner's Saltix (`signerFor`); said before anything is
 *  signed. With the network that answers. */
async function ownerSigner(what: string, owner: string | null, keyPath: string, flags: Map<string, string | true>, reach: Reach, log: DevLog): Promise<Signer & { network: string; genesis: string }> {
  if (owner === null) throw new Error(`${what}: not registered yet (grain publish registers an app; grain show --slug S says what the registry holds)`);
  const signer = signerFor({ wallet: flags.get("wallet") === true, keyPath, named: flags.has("key"), owner, what });
  const { network, genesis } = await nodeCall<{ network: string; genesis: string }>(reach.node, "node_status");
  log.onNetwork(network);
  log.step("signer", "ok", signer.by === "key" ? `key_${signer.why}` : `wallet_${signer.why}`);
  console.log(ownerLine(signer, network, owner, keyPath));
  return { ...signer, network, genesis };
}

/** A command of the registry asked on the release's network, the Salarium chain, which holds none. */
class NotMovedYet extends Error {
  constructor(command: string) {
    super(`grain ${command} asks the registry of profiles, usernames and ratings, and that part of the network has not moved to the Salarium ` +
      "chain yet: it is coming. What the network does today: grain publish (an app's page), grain pair and grain status (its server, paired by a scan in " +
      "the owner's Saltix), grain configure and grain access (its server keys, who may use it), grain fund, grain retire, grain show, grain faucet, grain doctor — and " +
      "everything on this computer: init, dev, lint, icon, bundle");
    this.name = "NotMovedYet";
  }
}

/** A call that would change nothing: said, and nothing signed or sent (exit 0). */
class NothingToChange extends Error {}

/** What the project keeps of an owner's call a key file here sends (`.grain/publish.json`), so that `grain doctor` says
 *  where it stands until it landed: for the project's own app only. */
interface Keep {
  record: (sent: Sent) => void;
  forget: (sent: Sent) => void;
}

/** `keep` for a call about `slug` when it is the project's own app (grain.json's slug here), else none. */
function keepFor(slug: string, manifestPath: string, where: { network: string; genesis: string }, makes: (sent: Sent) => Pick<SentRecord, "access" | "revision">,
  then?: (record: SentRecord) => void): Keep | undefined {
  let own: string | null = null;
  try {
    own = existsSync(manifestPath) ? readManifest(manifestPath).manifest.slug : null;
  } catch {
    own = null;
  }
  if (own !== slug) return undefined;
  const dir = dirname(resolve(manifestPath));
  return {
    record: (sent) => {
      const record = recordOf(sent, 0, Date.now(), makes(sent));
      recordSent(dir, { ...where, slug }, record);
      then?.(record);
    },
    forget: (sent) => forgetSent(dir, sent.id),
  };
}

/** Where a command's waits are said: one line rewritten in place on a terminal, a line every 15 seconds elsewhere. */
const waitOut = (): WaitOut => ({ tty: process.stdout.isTTY === true, print: (line) => console.log(line), progress: rewriteLine((text) => process.stdout.write(text)) });

/** The owner's call that `build` makes from what the registry holds, by `signer`: signed with its key file (one call of
 *  the account at a time, `sendSettled`), or done in the owner's Saltix and waited for. Either way the steps' log gets
 *  where it ended (`registry`). */
async function ownerCall(signer: Signer, build: (secret?: Uint8Array) => Promise<GrainCall>, flags: Map<string, string | true>, reach: Reach, log: DevLog,
  keep?: Keep): Promise<number> {
  // What the registry holds already is never signed again: nothing to change, nothing sent (as grain publish).
  const said = (call: GrainCall) => {
    log.step("registry", "ok", "unchanged");
    console.log(`nothing to change: ${unchangedWords(call)}; nothing signed or sent`);
    return 0;
  };
  if (signer.by === "wallet") {
    const call = await build();
    if (await unchanged(reach.node, call)) return said(call);
    console.log(inSaltix(call));
    const limit = Number(text(flags, "timeout", "600")) * 1000;
    const w = new Waiting(waitOut(), "waiting for the owner's Saltix, then the registry", limit);
    const ok = await waitForRegistry(reach.node, call, limit, 3000, () => w.at("not in the registry yet"));
    w.done();
    log.step("registry", ok ? "ok" : "timeout", ok ? "set" : "not_signed");
    console.log(ok ? "the registry has it" : "not in the registry yet: check with grain show");
    return ok ? 0 : 1;
  }
  // Built again whenever the pool refuses it for an earlier call of the account: by then that call may have made it.
  const fresh = async () => {
    const call = await build(signer.secret);
    if (await unchanged(reach.node, call)) throw new NothingToChange(unchangedWords(call));
    return call;
  };
  try {
    return await keyCall(fresh, signer.secret, flags, reach, (sent) => `${sent.call}: transaction ${sent.id} (fee ${salt(sent.fee)} SALT)`, log, keep);
  } catch (e) {
    if (!(e instanceof NothingToChange)) throw e;
    log.step("registry", "ok", "unchanged");
    console.log(`nothing to change: ${e.message}; nothing signed or sent`);
    return 0;
  }
}

/**
 * Send the call `build` makes, signed with `secret`, and wait until it landed (unless `--no-wait`): a command returns
 * once the registry holds what it made, so the next one is built above it (its nonce, a profile's revision). `said`
 * names the transaction once the pool took it; the wait is said as it goes, and logged as `registry`.
 */
async function keyCall(build: () => Promise<GrainCall>, secret: Uint8Array, flags: Map<string, string | true>, reach: Reach, said: (s: Sent) => string, log: DevLog,
  keep?: Keep): Promise<number> {
  const wait = flags.get("no-wait") !== true;
  // Who says when it landed: grain doctor for a call the project keeps, grain show for any other.
  const ask = keep ? `grain doctor${reach.flags}` : "grain show";
  let w: Waiting | null = null;
  // One deadline for the whole wait, an earlier call of the account's included: each line says how long is left of it.
  const end = Date.now() + SETTLE_MS;
  const { sent, landed } = await sendSettled(build, secret, signing(flags, reach), {
    wait, end,
    onSent: (s) => {
      (w as Waiting | null)?.done();
      console.log(said(s));
      // Kept before the wait: a run cut short (Ctrl-C, a tool's timeout) leaves grain doctor something to follow.
      keep?.record(s);
      if (wait) console.log(`Waiting for it to land: ${LANDS_IN} (Ctrl-C stops waiting; the transaction stays sent, and ${ask} says when it landed)`);
      w = new Waiting(waitOut(), s.call, end - Date.now());
    },
    // Before the pool took it: the account's earlier call still pending.
    onWait: (stage) => (w ??= new Waiting(waitOut(), "waiting", end - Date.now())).at(stage),
  });
  (w as Waiting | null)?.done();
  if (!wait) {
    log.step("registry", "waiting", "no_wait");
    console.log(`sent: it lands in the registry in a few minutes (${LANDS_IN}); ${ask} says when it has landed`);
  } else if (landed === null) {
    log.step("registry", "waiting", "unknown");
    console.log(`the node cannot say where the transaction is: ${ask} says when the registry has it`);
  } else {
    log.step("registry", landed ? "ok" : "timeout", landed ? "set" : "not_landed");
    if (landed) keep?.forget(sent);
    console.log(landed ? "the registry has it" : `not in the registry yet: ${ask} says when it is`);
  }
  return landed === false ? 1 : 0;
}

/** Files of a project, each written at its place in `dir`. */
function writeAll(dir: string, files: [path: string, text: string][]): void {
  for (const [path, text] of files) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

/** What `grain init --chat` says is next, for a chat alone and for one that joined a page. */
const CHAT_NEXT = "next: npm install, then npm test: the chat runs under test on this computer (testChat). Once the app exists its server is " +
  "paired by a scan — grain status, then grain pair —, and npm start answers the app's chat in Saltix";

/**
 * `grain init --chat` where a project stands already: a page's gets the program that answers the app's chat, beside the
 * page and changing nothing of it. Everything is judged before anything is written; a file the program would write
 * over is its owner's, and stops it.
 */
function chatJoinsPage(dir: string, flags: Map<string, string | true>, log: DevLog): number {
  const path = join(dir, MANIFEST_FILE);
  const { manifest } = readManifest(path);
  if (flags.get("chat") !== true || isChatOnly(manifest)) {
    throw new Error(`${path} exists already` + (isChatOnly(manifest) || existsSync(join(dir, CHAT_SPEC_FILE)) ? ""
      : ": --chat adds a program that answers the app's chat to it"));
  }
  for (const flag of ["slug", "name", "name-ru"]) {
    if (flags.has(flag)) throw new UsageError(`--${flag} is a new project's: ${path} says this app's name already`);
  }
  const names = manifest.name as { en: string; ru?: string };
  const files = chatTemplate.chatFiles(manifest.slug, names);
  const there = files.map(([file]) => file).find((file) => existsSync(join(dir, file)));
  if (there !== undefined) throw new Error(`${join(dir, there)} exists already: nothing was added`);
  const packagePath = join(dir, "package.json");
  const [sdk, cli] = [chatTemplate.sdkDependency(dir), chatTemplate.cliDependency(dir)];
  let own: Record<string, unknown>;
  try {
    own = JSON.parse(existsSync(packagePath) ? readFileSync(packagePath, "utf8") : chatTemplate.pagePackageJson(manifest.slug, cli)) as Record<string, unknown>;
  } catch (e) {
    throw new Error(`${packagePath}: ${(e as Error).message}: nothing was added`);
  }
  const { text, kept } = chatTemplate.packageWithChat(own, JSON.parse(chatTemplate.chatPackageJson(manifest.slug, sdk, cli)) as Record<string, unknown>);
  log.at(dir);
  writeAll(dir, [...files, ["package.json", text]]);
  ensureGitignore(dir);
  console.log(`"${manifest.slug}" has a program for its chat in ${dir}, beside its page: ${files.map(([file]) => file).join(", ")}; chat.json holds the ` +
    `commands people run, chat.mjs what each answers`);
  if (kept.length > 0) {
    console.log(`note: package.json keeps its own ${kept.join(" and ")}: the program is run by node server.mjs and tested by node --test "test/*.test.mjs"`);
  }
  console.log(CHAT_NEXT);
  log.step("init", "ok", "chat_added");
  return 0;
}

/** `grain icon`'s run: a picture it cannot make an icon of is refused in the steps' log by its reason, then said. */
function iconRun(run: () => number, log: DevLog): number {
  try {
    return run();
  } catch (e) {
    if (e instanceof IconError) log.step("icon", "refused", e.reason);
    throw e;
  }
}

/** What stops a project, and what it is warned of, with nothing of the network asked: what `grain lint` says of it and
 *  what `grain draft` is refused by; `site`: a site's host. */
async function projectProblems(manifestPath: string, keyPath: string): Promise<{ errors: string[]; warnings: string[]; site: string | null }> {
  const { manifest, signed } = readManifest(manifestPath);
  const owner = existsSync(keyPath) ? publicKeyOf(readKey(keyPath)) : undefined;
  const { errors, warnings } = lint(manifest, owner);
  if (signed && !verifyManifest(signed)) errors.push("signature: does not check against owner_key");
  // What Saltix's Connect sheet shows before anyone signs in: the profile, the icon, the permissions (19-connect §12).
  const projectDir = dirname(resolve(manifestPath));
  const reader = await chainModule();
  for (const more of [lintConnect(projectDir, manifest), lintIcon(projectDir, manifest), lintEvm(reader, manifest, projectDir)]) {
    errors.push(...more.errors);
    warnings.push(...more.warnings);
  }
  warnings.push(...lintPermissionsUse(projectDir, manifest));
  // An older grain init's placeholder origin (a new project starts sealed): a page nobody hosts, which grain publish
  // seals into the network instead; grain bundle seals it now, and the warning goes.
  if (placeholderHosted(manifest)) {
    warnings.push(`entry: ${"hosted" in manifest.entry ? manifest.entry.hosted.url : ""} is an older grain init's placeholder (an example domain, no host): ` +
      "grain publish seals public/ into the network in its place, and grain bundle seals it now; only a page you host yourself names its own https origin");
  }
  // A page's frame: inside the safe area, or edge to edge with viewport-fit=cover (12-grains §7). A chat-only grain has
  // none.
  let site: string | null = null;
  if (!("chat" in manifest.entry)) {
    const publicDir = join(projectDir, "public");
    if (!siteAlone(projectDir)) warnings.push(...lintPages(publicDir));
    if (existsSync(publicDir)) {
      const said = lintSite(reader, manifest, publicDir, filesUnder(publicDir, false));
      errors.push(...said.errors);
      warnings.push(...said.warnings);
      site = said.host;
    }
    // What grain bundle refuses, said before it does: a bundle is served by the network to anyone by its hash.
    for (const s of secretsUnder(publicDir)) {
      errors.push(`public/${s.name}: ${s.what} under public/ would go into the bundle, which the network serves to anyone: move it out (grain bundle refuses it)`);
    }
  }
  return { errors, warnings, site };
}

/** All of stdin, when it is piped in. */
async function stdinText(): Promise<string | undefined> {
  if (process.stdin.isTTY) return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

async function main(argv: string[], log: DevLog): Promise<number> {
  const { command, topic, positional, flags, all } = parse(argv);
  const manifestPath = text(flags, "manifest", MANIFEST_FILE);
  /** Where a command of the registry reaches one: --node, a node of one's own. The release's network is the Salarium
   *  chain, which holds no registry: there such a command says what has not moved yet — as it asks where to reach,
   *  before it reads, makes or signs anything, so that no key is made and nobody is asked for one for a call that
   *  cannot be sent. */
  const reach = (): Reach => {
    const r = reachOf(flags, all("relay"));
    if (r === null) throw new NotMovedYet(command);
    return r;
  };
  const keyPath = text(flags, "key", KEY_FILE);
  /** `--slug S` of a command of the chain that takes another name than the project's own: its value, or nothing
   *  where it was not given. Left without its value it is a misuse — never the project's own name in its place,
   *  which would show, or pay for, another app than the one meant. */
  const nameGiven = (): string | undefined => {
    const given = flags.get("slug");
    if (given === true) throw new UsageError("--slug S: a name of the network (the project's own app unless told)");
    return given;
  };
  switch (command) {
    case "init": {
      const dir = resolve(positional[0] ?? ".");
      const chat = flags.get("chat") === true;
      const signIn = flags.get("sign-in") === true;
      const site = flags.get("site") === true;
      if (chat && signIn) throw new UsageError("--chat or --sign-in: a chat-only app has no page to sign in to");
      if (site && (chat || signIn)) throw new UsageError("--site alone: a site's pages are for everyone, opened in Saltix's browser");
      if (existsSync(join(dir, MANIFEST_FILE))) return chatJoinsPage(dir, flags, log);
      // The slug is the app's name on the network (people open it at its address): a name's form. One made of the
      // directory's name takes _ wherever that has something else.
      const slug = text(flags, "slug", basename(dir).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+/, "").replace(/_+$/, "").slice(0, 32).replace(/_+$/, ""));
      if (handleProblem({ name: slug }) !== null) {
        throw new Error(`the slug "${slug}" is no name of the network: 1 to 32 of a-z, 0-9 and _, a letter first, no __ and no _ at the end` +
          (flags.has("slug") ? "" : ` (it comes from the directory's name: pass --slug)`));
      }
      const short = slug.length < 8
        ? `note: "${slug}" is shorter than 8 characters, and such a name is sold by auction, in Saltix: grain publish buys a slug of 8 or more at once`
        : null;
      const given = (flag: string) => (flags.has(flag) ? text(flags, flag) : undefined);
      const names = initNames(slug, given("name"), given("name-ru"));
      mkdirSync(chat ? dir : join(dir, "public"), { recursive: true });
      log.at(dir);
      const ownerKey = newKey(join(dir, KEY_FILE));
      const manifest: Manifest = {
        slug, version: 1, ...ownerOf(ownerKey), name: names.ru === undefined ? { en: names.en } : { en: names.en, ru: names.ru }, description: { en: "" }, icon: "00".repeat(32),
        entry: { chat: {} }, permissions: chat ? 4 : site ? 0 : 1, sponsor: null, min_host: 1,
      };
      if (!manifest.description.en) delete (manifest.description as Record<string, string>).en;
      if (site) {
        writeAll(dir, [
          ...siteFiles(names), [".gitignore", template.gitignore], ["AGENTS.md", siteAgentsMd(slug, template.PROTOCOL_DOCS)], ["CLAUDE.md", template.claudeMd],
          ["README.md", siteReadme(slug)], ["package.json", chatTemplate.pagePackageJson(slug, chatTemplate.cliDependency(dir))],
        ]);
        writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(sealed(manifest, makeBundle(join(dir, "public")), { sources: [] }), null, 2) + "\n");
        console.log(`a site "${slug}" in ${dir}: people will open it at ${saltHost(slug)} in Saltix; owner public key ${ownerKey}: its secret is in ${KEY_FILE} ` +
          `(keep it secret; grain publish --key ${KEY_FILE}: its account then owns the site)`);
        if (names.note) console.log(`note: ${names.note}`);
        if (short) console.log(short);
        console.log(`next: npm install in ${dir} (it links the grain command), then npx grain dev and public/'s pages; AGENTS.md says what a site can do, grain lint checks its links`);
        log.step("init", "ok", "site");
        return 0;
      }
      // Every app ships a Connect profile: what Saltix shows before anyone signs in (19-connect §11).
      writeFileSync(join(dir, CONNECT_FILE), template.connectJson(slug, names.en, chat, names.ru));
      writeFileSync(join(dir, ".gitignore"), template.gitignore);
      // The rules a coding agent follows (an app's page: safe by default, full screen with viewport-fit=cover), for every
      // agent and for Claude Code.
      writeFileSync(join(dir, "AGENTS.md"), template.agentsMd(slug, chat));
      writeFileSync(join(dir, "CLAUDE.md"), template.claudeMd);
      if (chat) {
        writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + "\n");
        writeAll(dir, chatTemplate.chatFiles(slug, names));
        writeFileSync(join(dir, "package.json"), chatTemplate.chatPackageJson(slug, chatTemplate.sdkDependency(dir), chatTemplate.cliDependency(dir)));
        writeFileSync(join(dir, "README.md"), template.chatReadme(slug));
        console.log(`a chat-only grain "${slug}" in ${dir}; owner public key ${ownerKey}: its secret is in ${KEY_FILE} (keep it secret)`);
        if (names.note) console.log(`note: ${names.note}`);
        if (short) console.log(short);
        console.log(CHAT_NEXT);
        log.step("init", "ok", "chat");
        return 0;
      }
      // A page that works on its own; with --sign-in, one for some people only that checks first and renders after.
      writeFileSync(join(dir, "public", "index.html"), template.indexHtml(names.page, signIn));
      writeFileSync(join(dir, "public", "app.js"), template.appJs(slug, signIn));
      const bridge = fileURLToPath((import.meta as unknown as { resolve(s: string): string }).resolve("@saltix/grain/bundle"));
      copyFileSync(bridge, join(dir, "public", "grain.js"));
      // Sealed from the start, as grain publish will put it into the network: no placeholder host to be told about, and
      // the Connect sheet's preview says what users will read (a sealed app's code changes only with a version its
      // owner signs). grain publish and grain dev seal public/ again as it changes.
      writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(sealed(manifest, makeBundle(join(dir, "public")), { sources: [] }), null, 2) + "\n");
      writeFileSync(join(dir, "README.md"), template.readme(slug, signIn));
      // The grain command in the project itself: `npx grain` there runs this tool, never a registry's package of that name.
      writeFileSync(join(dir, "package.json"), chatTemplate.pagePackageJson(slug, chatTemplate.cliDependency(dir)));
      console.log(`a grain "${slug}" in ${dir}: people will open it at ${saltHost(slug)} in Saltix; owner public key ${ownerKey}: its secret is in ${KEY_FILE} (keep it secret; ` +
        `grain dev signs with it, and grain publish only with --key ${KEY_FILE}: its account then owns the app)`);
      if (names.note) console.log(`note: ${names.note}`);
      if (short) console.log(short);
      console.log(`next: npm install in ${dir} (it links the grain command), then npx grain dev; grain doctor says what publishing it takes`);
      log.step("init", "ok", signIn ? "page_sign_in" : "page");
      return 0;
    }
    case "dev": {
      const port = Number(text(flags, "port", "8090"));
      if (isChatOnly(readManifest(manifestPath).manifest)) {
        throw new Error("a chat-only grain has no page to serve: run its chat server (npm start; docs/first-app.md)");
      }
      const secret = readKey(keyPath);
      if (flags.get("tap") === true && flags.get("check") !== true) throw new UsageError("--tap goes with --check: grain dev --check --tap");
      const site = siteAlone(process.cwd());
      if (flags.get("check") === true) {
        if (site) throw new Error("grain dev --check drives an app's page as Saltix frames it, and a site has no frame: grain lint checks its links and files; grain dev serves it to look at");
        // The simulator driven headless, once, and an exit status: for an agent or CI, where nobody watches a browser.
        return runCheck({ dir: process.cwd(), manifest: () => readManifest(manifestPath).manifest, secret, log, tap: flags.get("tap") === true });
      }
      const keyFile = typeof flags.get("app-key") === "string" ? (flags.get("app-key") as string) : undefined;
      const appKey = keyFile !== undefined || process.env[APP_KEY_ENV]?.trim() ? readAppKey(keyFile) : undefined;
      // This computer alone unless asked: the server signs with owner.key and takes writes to its development registry.
      const host = text(flags, "host", DEV_HOST);
      await serve(process.cwd(), () => readManifest(manifestPath).manifest, secret, port, host, { appKey });
      // Serving until stopped: Ctrl-C (or a supervisor's SIGTERM) is how it ends, and the log's last line says so.
      stopsOk = true;
      const served = readManifest(manifestPath).manifest;
      log.step("serve", "ok", "sealed" in served.entry ? "sealed" : placeholderHosted(served) ? "page" : "hosted");
      console.log(`serving ${resolve("public")} on ${host}:${port}${host === DEV_HOST ? " (this computer only; --host 0.0.0.0 for a phone on the same network)" : ""}`);
      if (site) {
        console.log(`  the site, by the rules of Saltix's browser: http://localhost:${port}/`);
        return await new Promise<number>(() => {});
      }
      console.log(`  a development registry at http://localhost:${port}/api/dev/rpc (node for your server): ` +
        (appKey ? `${appKey.network} ${appKey.genesis}…, naming the developer key's server key` : "pass --app-key to run your server from its developer key against it"));
      console.log(`  a debug Saltix in the emulator: ${linkFor(`http://10.0.2.2:${port}`)}`);
      console.log(`  this computer:                  ${linkFor(`http://localhost:${port}`)}`);
      console.log(`  the simulator (your page framed as in Saltix, the wallet's controls, the Fold's sizes): ${simulatorFor(`http://localhost:${port}`)}`);
      return await new Promise<number>(() => {});
    }
    case "lint": {
      const { errors, warnings, site } = await projectProblems(manifestPath, keyPath);
      // The network's own word on a project nothing above stops: its package made and checked by the chain's code, as
      // every node that keeps it checks one, and where the last publish from here left it.
      const app = errors.length === 0 ? await lintApp(manifestPath) : null;
      if (app !== null && app.error !== null) errors.push(app.error);
      for (const w of warnings) console.log(`warning: ${w}`);
      for (const e of errors) console.error(`error: ${e}`);
      log.step("lint", errors.length > 0 ? "refused" : "ok", errors.length > 0 ? (app !== null ? "package" : "errors") : warnings.length > 0 ? "warnings" : "clean");
      if (app !== null && app.error === null) {
        console.log(app.line);
        if (site !== null) console.log(`a site: ${site} in Saltix, once it is published`);
      }
      return errors.length === 0 ? 0 : 1;
    }
    case "draft": {
      const out = text(flags, "out", join(dirname(resolve(manifestPath)), ".grain", "draft"));
      const { errors } = await projectProblems(manifestPath, keyPath);
      const made = errors.length === 0 ? await draftApp(manifestPath, out) : null;
      if (made !== null && made.error !== null) errors.push(made.error);
      for (const e of errors) console.error(`error: ${e}`);
      log.step("draft", errors.length > 0 ? "refused" : "ok", errors.length > 0 ? (made !== null ? "package" : "errors") : "made");
      if (made === null || made.error !== null) return 1;
      console.log(flags.get("json") === true
        ? JSON.stringify({ name: made.name, size: made.size, dir: resolve(out), files: made.files })
        : `${appWritten(made.name)}: a draft of ${made.size} bytes in ${out}, as grain publish would bring it; nothing was published`);
      return 0;
    }
    case "icon": {
      const fix = flags.get("fix") === true;
      const given = flags.get("background");
      const background = typeof given === "string" ? parseColour(given) : null;
      if (given !== undefined && background === null) throw new UsageError("--background #rrggbb");
      const preview = typeof flags.get("preview") === "string" ? (flags.get("preview") as string) : undefined;
      const dir = dirname(resolve(manifestPath));
      const monogram = flags.get("monogram");
      if (monogram !== undefined) {
        // An icon with no picture: letters on a colour, written where the project keeps its icon unless --out says.
        if (typeof monogram !== "string") throw new UsageError("--monogram L: one or two letters or digits (A-Z, 0-9)");
        if (positional.length > 0 || fix || flags.has("fit")) throw new UsageError("grain icon --monogram L [--background #rrggbb] [--out icon.png]: no picture");
        const out = typeof flags.get("out") === "string" ? (flags.get("out") as string) : join(dir, "icon.png");
        const seed = existsSync(manifestPath) ? readManifest(manifestPath).manifest.slug : monogram;
        let refused = "check";
        const code = iconRun(() => runIcon({ input: "", monogram, seed, out, background, preview, dir, manifestPath, onRefused: (r) => (refused = r) }), log);
        log.step("icon", code === 0 ? "ok" : "refused", code === 0 ? "monogram" : refused);
        return code;
      }
      const input = positional[0];
      const out = fix ? positional[1] : typeof flags.get("out") === "string" ? (flags.get("out") as string) : undefined;
      if (!input || (fix && !out)) {
        throw new UsageError(fix ? "grain icon --fix <picture> <icon.png>" : "grain icon <icon.png>, grain icon <picture> --out icon.png, or grain icon --monogram L");
      }
      const fit = flags.get("fit");
      if (fit !== undefined && fit !== "crop" && fit !== "contain" && fit !== "mark") throw new UsageError("--fit crop, contain or mark");
      let refused = "check";
      const code = iconRun(() => runIcon({ input, out, fit: fit as Fit | undefined, background, preview, dir, manifestPath, onRefused: (r) => (refused = r) }), log);
      // Refused: why, by the check's own code (alpha, dimensions, hash…), never only that it was checked.
      log.step("icon", code === 0 ? "ok" : "refused", code === 0 ? (out === undefined ? "checked" : "made") : refused);
      return code;
    }
    case "sign": {
      if (placeholderHosted(readManifest(manifestPath).manifest)) {
        throw new Error("grain.json's entry is grain init's placeholder (an example domain): grain sign is for a page at your own https origin " +
          "(set entry.hosted to it first); grain publish puts public/ into the network without one");
      }
      const signed = signedFor(manifestPath, readKey(keyPath));
      const out = text(flags, "out", "signed.json");
      writeFileSync(out, JSON.stringify(signed, null, 2) + "\n");
      console.log(`${out}: serve it at /.well-known/saltix-grain`);
      return 0;
    }
    case "publish": {
      const days = flags.get("days");
      if (days !== undefined && (days === true || !/^\d{1,4}$/.test(days) || Number(days) < 1)) throw new UsageError("--days N: the days of keeping to leave paid, 1 or more");
      const timeout = text(flags, "timeout", "240");
      if (!/^\d{1,5}$/.test(timeout)) throw new UsageError("--timeout S: seconds to wait for the keepers at most");
      return publishRun({
        manifestPath, keyPath, keyNamed: flags.has("key"), relays: all("relay"), buyName: flags.get("no-buy") !== true,
        ...(typeof days === "string" ? { days: Number(days) } : {}),
        timeoutMs: Number(timeout) * 1000, wait: flags.get("no-wait") !== true, code: flags.get("code") === true, out: waitOut(), log,
        print: (line) => console.log(line),
      });
    }
    case "fund": {
      const days = flags.get("days");
      if (days !== undefined && (days === true || !/^\d{1,4}$/.test(days) || Number(days) < 1)) {
        throw new UsageError("--days N: the days of keeping to pay for, 1 or more (30 unless told)");
      }
      const name = nameGiven() ?? appNameOf(readManifest(manifestPath).manifest);
      return fundRun({
        dir: dirname(resolve(manifestPath)), name, keyPath, days: typeof days === "string" ? Number(days) : 30, relays: all("relay"), log,
        print: (line) => console.log(line),
      });
    }
    case "retire": {
      // With --node, a registry of one's own: the slug closed for good, its deposit back 30 days later.
      if (flags.get("node") !== undefined) {
        const r = reach();
        const slug = text(flags, "slug");
        const secret = readKey(keyPath);
        return keyCall(() => retireCall(slug, r.node, secret), secret, flags, r, (sent) => `retire ${slug}: transaction ${sent.id} (fee ${salt(sent.fee)} SALT)`, log);
      }
      const name = nameGiven() ?? appNameOf(readManifest(manifestPath).manifest);
      return retireRun({
        dir: dirname(resolve(manifestPath)), name, keyPath, release: flags.get("release") === true, relays: all("relay"), log,
        print: (line) => console.log(line),
      });
    }
    case "show": {
      const slug = nameGiven() ?? appNameOf(readManifest(manifestPath).manifest);
      return showRun(dirname(resolve(manifestPath)), slug, all("relay"), log, flags.get("json") === true, (line) => console.log(line));
    }
    case "bundle": {
      const { manifest } = readManifest(manifestPath);
      const made = makeBundle(join(text(flags, "dir", "."), "public"));
      const list = (name: string) => (typeof flags.get(name) === "string" ? (flags.get(name) as string).split(",").filter(Boolean) : undefined);
      const next = sealed(manifest, made, {
        sources: list("sources"), start: typeof flags.get("start") === "string" ? (flags.get("start") as string) : undefined, connect: list("connect"),
      });
      const out = text(flags, "out", "bundle.zip");
      writeFileSync(out, made.zip);
      writeFileSync(manifestPath, JSON.stringify(next, null, 2) + "\n");
      console.log(`${out}: ${made.files.length} files, ${made.size} bytes, bundle ${made.hash}`);
      const sources = "sealed" in next.entry ? next.entry.sealed.sources : [];
      console.log(sources.length > 0
        ? `${manifestPath} names it, and your sources ${sources.join(", ")} (upload ${out} there too); grain publish makes it the next version`
        : `${manifestPath} names it; grain publish puts the bundle into the network itself, no hosting needed (the next version, if the app is published)`);
      return 0;
    }
    case "chat-spec": {
      const spec = readChatSpec(text(flags, "spec", CHAT_SPEC_FILE));
      const manifest = existsSync(manifestPath) ? readManifest(manifestPath).manifest : undefined;
      const secret = readKey(keyPath);
      const { errors, warnings } = lintChatSpec(spec, manifest, publicKeyOf(secret));
      for (const w of warnings) console.log(`warning: ${w}`);
      for (const e of errors) console.error(`error: ${e}`);
      if (errors.length > 0) return 1;
      const certPath = flags.get("cert");
      const cert = typeof certPath === "string" ? readCert(certPath) : null;
      const out = text(flags, "out", CHAT_DOCUMENT_FILE);
      const doc = signedChatDocument(spec, secret, cert, out);
      writeFileSync(out, JSON.stringify(doc, null, 2) + "\n");
      console.log(`${out}: ${spec.slug}'s chat spec v${spec.version}, ${spec.commands.length} commands` +
        (cert ? `; serve it at /.well-known/saltix-grain-chat` : `; add --cert ${CERT_FILE} for the document to serve, or pass the spec to ChatServer`));
      return 0;
    }
    case "cert": {
      const serverKey = text(flags, "server", SERVER_KEY_FILE);
      if (positional[0] === "init") {
        const key = newKey(serverKey);
        console.log(`a server key in ${serverKey} (keep it secret, on your server); its public key ${key}`);
        console.log(`next: grain cert (the owner key certifies it)`);
        return 0;
      }
      const given = flags.get("server-key");
      const key = typeof given === "string" ? given.toLowerCase() : publicKeyOf(readKey(serverKey));
      const slug = text(flags, "slug", existsSync(manifestPath) ? readManifest(manifestPath).manifest.slug : undefined);
      const { cert, warnings } = issueCert(readKey(keyPath), slug, key, Number(text(flags, "days", "30")));
      for (const w of warnings) console.log(`warning: ${w}`);
      const out = text(flags, "out", CERT_FILE);
      writeFileSync(out, JSON.stringify(cert, null, 2) + "\n");
      console.log(`${out}: ${slug}'s server key ${key} until ${new Date(cert.expires_at).toISOString()}`);
      return 0;
    }
    case "configure": {
      // The release's network is the Salarium chain, where an app's server keys are a document its key signs;
      // --node sends the call to a registry behind a node of one's own — a development registry's.
      if (typeof flags.get("node") !== "string") {
        const named = all("server");
        if (named.length === 0 && flags.get("revoke-all") !== true) {
          throw new UsageError("--server KEY (up to 4), or --revoke-all to name none: nothing would speak for the app but its package");
        }
        if (named.length > 0 && flags.get("revoke-all") === true) throw new UsageError("--server or --revoke-all, not both");
        return configureRun({
          dir: dirname(resolve(manifestPath)), manifestPath, name: nameGiven() ?? appNameOf(readManifest(manifestPath).manifest), keyPath,
          relays: all("relay"), log, print: (line) => console.log(line),
        }, named, typeof flags.get("category") === "string" ? (flags.get("category") as string) : undefined);
      }
      const r = reach();
      const slug = text(flags, "slug");
      const servers = all("server").map(serverKeyArgOf);
      if (servers.length === 0 && flags.get("revoke-all") !== true) {
        throw new Error("--server KEY (up to 4), or --revoke-all to name none: every developer key would stop at once");
      }
      if (servers.length > 0 && flags.get("revoke-all") === true) throw new Error("--server or --revoke-all, not both");
      const category = typeof flags.get("category") === "string" ? (flags.get("category") as string) : undefined;
      const signer = await ownerSigner(slug, (await grainGet(r.node, slug))?.owner ?? null, keyPath, flags, r, log);
      // From protocol version 2 a key is named with its proof (24-app-studio §2), which only reaches the owner's Saltix
      // with the key's pairing: a key this computer holds goes in by grain pair, not by hand in My apps.
      if (signer.by === "wallet" && servers.length > 0) {
        const version = networkVersion(await nodeCall<VersionStatus>(r.node, "node_status"));
        if (version >= 2) {
          throw new Error(`the network runs protocol version ${version}: the owner's Saltix names a server key with its proof, ` +
            `which comes with its pairing: run grain pair --app ${slug} on the computer that holds the key and scan its QR code ` +
            `in Saltix (or sign here with --key, the owner's key file, on the test network)`);
        }
      }
      return ownerCall(signer, (secret) => configureCall(r.node, slug, servers, category, secret), flags, r, log);
    }
    case "access": {
      if (typeof flags.get("node") !== "string") {
        const anyone = flags.get("public") === true;
        if (anyone === (flags.get("private") === true)) throw new UsageError("--public or --private");
        return accessRun({
          dir: dirname(resolve(manifestPath)), manifestPath, name: nameGiven() ?? appNameOf(readManifest(manifestPath).manifest), keyPath,
          relays: all("relay"), log, print: (line) => console.log(line),
        }, anyone, all("member"));
      }
      const r = reach();
      const open = flags.get("public") === true;
      if (open === (flags.get("private") === true)) throw new Error("--public or --private");
      const slug = text(flags, "slug");
      const members = membersOf(all("member"));
      const signer = await ownerSigner(slug, (await grainGet(r.node, slug))?.owner ?? null, keyPath, flags, r, log);
      // The owner said public or private: a registration's pending "make it private" here is theirs to decide no more,
      // and the call they sent is the one grain doctor follows.
      const projectDir = dirname(resolve(manifestPath));
      let kept = false;
      const keep = keepFor(slug, manifestPath, signer, () => ({ access: { public: open, members } }), (record) => {
        kept = true;
        accessDecided(projectDir, slug, record);
      });
      const code = await ownerCall(signer, (secret) => accessCall(r.node, slug, open, members, secret), flags, r, log, keep);
      if (code === 0 && !kept) accessDecided(projectDir, slug);
      return code;
    }
    case "rate": {
      const r = reach();
      const score = Number(text(flags, "score"));
      const review = typeof flags.get("review") === "string" ? (flags.get("review") as string) : "";
      if (!existsSync(keyPath)) {
        console.log(`a rating is signed by the rater's account: in Saltix (Marketplace → ${text(flags, "slug")} → Rate), or with --key on test networks`);
        return 1;
      }
      const rater = readKey(keyPath);
      return keyCall(() => rateCall(r.node, text(flags, "slug"), score, review, rater), rater, flags, r,
        (sent) => `rate ${text(flags, "slug")} ${score}: transaction ${sent.id} (fee ${salt(sent.fee)} SALT); a rating names its account`, log);
    }
    case "bind": {
      const r = reach();
      const clear = flags.get("clear") === true;
      const slug = clear ? null : text(flags, "slug");
      const typed = text(flags, "handle");
      const handle = parseHandle(typed);
      if (handle === null) throw new Error(`${typed}: not a name (@anna: 1 to 32 of a-z 0-9 _, a letter first)`);
      // A username is its holder's: the holder's key file, or their Saltix, binds it.
      const signer = await ownerSigner(typed, (await handleGet(r.node, handle))?.owner ?? null, keyPath, flags, r, log);
      return ownerCall(signer, (secret) => (secret ? bindCall(r.node, typed, slug, secret) : Promise.resolve({ bind: { handle, slug } })), flags, r, log);
    }
    case "app-key": {
      if (positional[0] === "make") {
        const r = reach();
        const status = await nodeCall<{ network: "mainnet" | "testnet" | "devnet"; genesis: string }>(r.node, "node_status");
        refuseKeyFileOn(status.network, "a developer key made from a key file here");
        const secret = readKey(text(flags, "server", "server.key"));
        const key = AppKey.of(status.network, status.genesis, text(flags, "slug"), secret);
        const out = text(flags, "out", APP_KEY_FILE);
        writeAppKey(out, key);
        console.log(`${out}: the developer key of ${key.slug} on ${status.network} ${key.genesis}, server key ${key.publicKey} (owner-only; keep it secret)`);
        const described = await describeAppKey(key, r.node);
        if (described.registered !== true) console.log(`the registry does not name it yet: grain configure --slug ${key.slug} --server ${text(flags, "server", "server.key")}${r.flags}`);
        return 0;
      }
      if (positional.length > 0) {
        throw new Error("never put a developer key on the command line (shells keep their history): set SALTIX_APP_KEY, pass --file, or pipe it in");
      }
      const file = typeof flags.get("file") === "string" ? (flags.get("file") as string) : undefined;
      const key = readAppKey(file, process.env, file === undefined && !process.env.SALTIX_APP_KEY ? await stdinText() : undefined);
      // What the registry behind --node says of the key, unless told to ask nobody.
      const described = await describeAppKey(key, flags.get("offline") === true ? null : reach().node);
      console.log(JSON.stringify(described, null, 2));
      return described.registered === false ? 1 : 0;
    }
    case "pair": {
      const given = flags.get("timeout");
      if (given === true || (typeof given === "string" && !/^\d+$/.test(given))) throw new UsageError("--timeout S: seconds to wait at most");
      const field = (name: string): string | undefined => {
        const value = flags.get(name);
        if (value === true) throw new UsageError(`--${name} takes a value: copy the command from the app's page in Saltix`);
        return typeof value === "string" ? value : undefined;
      };
      const tty = process.stdout.isTTY === true;
      const cwd = process.cwd();
      const offered = field("deliver");
      if (offered !== undefined && ["app", "owner", "genesis", "name", "new", "no-wait", "timeout"].some((name) => flags.has(name))) {
        throw new UsageError("--deliver <link> stands alone: it puts another computer's offer in the app's chat, and pairs nothing here");
      }
      const reached = await reachFor(cwd, all("relay"), log);
      try {
        if (offered !== undefined) return await deliver({ dir: cwd, reached, flags: relayWords(all("relay")), offer: offered, log });
        return await pair({
          dir: cwd, reached, flags: relayWords(all("relay")), log,
          ...(field("app") !== undefined ? { app: field("app")! } : {}),
          ...(field("owner") !== undefined ? { owner: field("owner")! } : {}),
          ...(field("genesis") !== undefined ? { genesis: field("genesis")! } : {}),
          ...(field("name") !== undefined ? { name: field("name")! } : {}),
          fresh: flags.get("new") === true, wait: flags.get("no-wait") !== true,
          ...(typeof given === "string" ? { timeoutMs: Number(given) * 1000 } : {}),
          tty, ...(tty ? { progress: rewriteLine((text) => process.stdout.write(text)) } : {}),
        });
      } catch (e) {
        throw chainWords(e);
      } finally {
        keepReached(cwd, reached);
      }
    }
    case "status": {
      // On the release's network, the Salarium chain: where the project's server stands by the app's documents — a
      // page alone told with no network asked. With a node of one's own named (--node), by its registry's record.
      let state: KeyState;
      if (typeof flags.get("node") === "string") {
        const r = reach();
        state = await keyState(process.cwd(), r.node, r.flags);
      } else {
        const cwd = process.cwd();
        let reached: Awaited<ReturnType<typeof reachFor>> | undefined;
        try {
          state = await chainKeyState(cwd, async () => (reached = await reachFor(cwd, all("relay"), log)), relayWords(all("relay")));
        } finally {
          if (reached !== undefined) keepReached(cwd, reached);
        }
      }
      log.step("status", settled(state.status) ? "ok" : "refused", state.status);
      // The same words for a person and a program: `next` is never null, "nothing: …" when nothing is to run.
      const next = state.next ?? "nothing: the server is paired (npm start runs it; grain doctor checks the rest)";
      if (flags.get("json") === true) {
        const { grain: _grain, ...shown } = state;
        console.log(JSON.stringify({ ...shown, next }, null, 2));
      } else {
        console.log(`status: ${state.status}`);
        console.log(`  ${state.detail}`);
        if (state.warning) console.log(`warning: ${state.warning}`);
        console.log(`next: ${next}`);
      }
      return settled(state.status) ? 0 : 1;
    }
    case "doctor": {
      // On the release's network, the Salarium chain: where the project stands there. With a node of one's own named
      // (--node), the registry's doctor as before.
      const own = typeof flags.get("node") === "string";
      if (!own) {
        const cwd = process.cwd();
        const run = await doctorRun(cwd, keyPath, all("relay"), log, { gitOk: gitignoreOk(cwd), program: projectKind(cwd) === "chat" || existsSync(join(cwd, "chat.json")) });
        const first = run.findings.find((f) => !f.ok && !f.waiting) ?? run.findings.find((f) => !f.ok);
        log.step("doctor", run.outcome === "fix" ? "refused" : run.outcome === "waiting" ? "waiting" : "ok", first ? first.what.replace(/ /g, "_") : "done");
        if (flags.get("json") === true) {
          console.log(JSON.stringify({ outcome: run.outcome, exit: DOCTOR_EXIT[run.outcome], findings: run.findings, next: run.next }, null, 2));
        } else {
          for (const f of run.findings) console.log(`${f.ok ? "ok  " : f.waiting ? "wait" : "fix "} ${f.what.padEnd(15)} ${f.detail}${f.ok || !f.next ? "" : ` → ${f.next}`}`);
          console.log(`next: ${run.next}`);
        }
        return DOCTOR_EXIT[run.outcome];
      }
      const r = reach();
      const { state, findings, publish, next, outcome } = await doctor(process.cwd(), r.node, r.flags);
      // The first thing to do, else the first thing waited for: the log's reason, as the exit status tells the outcome.
      const first = findings.find((f) => !f.ok && !f.waiting) ?? findings.find((f) => !f.ok);
      log.step("doctor", outcome === "fix" ? "refused" : outcome === "waiting" ? "waiting" : "ok", first ? first.what.replace(/ /g, "_") : "done");
      if (publish !== null) log.step("doctor_publish", publish === "published" ? "ok" : "waiting", publish);
      if (flags.get("json") === true) {
        // `next` as the text's last line says it, "nothing: …" included: one answer for a person and a program.
        console.log(JSON.stringify({ status: state.status, publish, outcome, exit: DOCTOR_EXIT[outcome], findings, next }, null, 2));
      } else {
        for (const f of findings) {
          const tag = f.ok ? "ok  " : f.waiting ? "wait" : "fix ";
          console.log(`${tag} ${f.what.padEnd(15)} ${f.detail}${f.ok || !f.next ? "" : ` → ${f.next}`}`);
          if (f.warning) console.log(`warn ${f.what.padEnd(15)} ${f.warning}`);
        }
        console.log(`next: ${next}`);
      }
      return DOCTOR_EXIT[outcome];
    }
    case "sponsor": {
      const sponsorKey = text(flags, "key", SPONSOR_KEY_FILE);
      const sub = positional[0] ?? "show";
      if (sub === "init") {
        const key = newKey(sponsorKey);
        console.log(`a sponsor key in ${sponsorKey} (keep it secret, on your server); its public key ${key}`);
        console.log(`set "sponsor" in grain.json to its account: grain sponsor shows it`);
        return 0;
      }
      const r = reach();
      const secret = readKey(sponsorKey);
      if (sub === "show") {
        console.log(JSON.stringify(await sponsorStatus(r.node, secret), null, 2));
        return 0;
      }
      const exchange = text(flags, "exchange").toLowerCase();
      const call = sub === "open" ? { open: { exchange, amount: parseWork(text(flags, "amount")) } }
        : sub === "top-up" ? { topUp: { exchange, amount: parseWork(text(flags, "amount")) } }
        : sub === "close" ? { close: { exchange } } : null;
      if (call === null) throw new Error(`grain sponsor ${sub}: init, show, open, top-up or close`);
      const sent = await channel(call, secret, signing(flags, r));
      console.log(`${sub} the channel with ${exchange}: transaction ${sent.id} (fee ${salt(sent.fee)} SALT)`);
      return 0;
    }
    case "profile": {
      const r = reach();
      const { manifest } = readManifest(manifestPath);
      const slug = manifest.slug;
      const signer = await ownerSigner(slug, (await grainGet(r.node, slug))?.owner ?? null, keyPath, flags, r, log);
      if (flags.get("clear") === true) {
        return ownerCall(signer, (secret) => clearCall(r.node, slug, secret), flags, r, log, keepFor(slug, manifestPath, signer, () => ({ revision: null })));
      }
      const value = readConnectFile(text(flags, "profile", join(dirname(resolve(manifestPath)), CONNECT_FILE)));
      const placeholder = placeholderLinks(value);
      if (placeholder.length > 0) {
        log.step("profile", "refused", "placeholder_link");
        throw new Error(`${CONNECT_FILE}: ${placeholder.join("; ")}`);
      }
      // grain init's own words, about the counter it makes: a wallet would show them as this app's.
      const template = templateTexts(value);
      if (template.length > 0) {
        log.step("profile", "refused", "connect_template");
        throw new Error(`${CONNECT_FILE}: ${template.join("; ")}: rewrite it for this app (what it is, what it does, what it keeps), then grain profile again`);
      }
      if (signer.by === "key") {
        log.step("sign", "ok", "key_file");
        // The revision each build signs, which grain doctor waits for in the registry.
        let revision: number | null = null;
        const keep = keepFor(slug, manifestPath, signer, () => ({ revision }));
        return ownerCall(signer, async (secret) => {
          const call = await profileCall(r.node, slug, value, secret!);
          revision = "profile" in call && call.profile.profile ? call.profile.profile.profile.revision : null;
          return call;
        }, flags, r, log, keep);
      }
      // The owner's key stays in the wallet: it fills in its account and the revision, signs and sends (12-grains §10).
      const { link, profile, before } = await profileLinkFor(r.node, slug, value);
      if (profileHeld(await grainGet(r.node, slug), profile)) {
        log.step("registry", "ok", "unchanged");
        console.log(`nothing to change: the registry holds ${slug}'s Connect profile with these words already; nothing signed or sent`);
        return 0;
      }
      console.log(await QRCode.toString(link, { type: "terminal", small: true, errorCorrectionLevel: "L" }));
      console.log(`Scan it with the owner's Saltix: it shows ${slug}'s Connect profile as the sheet will, and sets it after the PIN.`);
      if (profile.version >= 2) console.log("It names a support address (the profile's format 2): a Saltix from before support addresses cannot read it, so update Saltix first.");
      console.log(`The link: ${link}`);
      console.log(`Waiting for the owner's Saltix, then the registry (${LANDS_IN} once they confirm)…`);
      log.step("link", "waiting", "shown");
      const limit = Number(text(flags, "timeout", "600")) * 1000;
      const w = new Waiting(waitOut(), "waiting for the owner's Saltix, then the registry", limit);
      const set = await waitForProfile(r.node, slug, profile, before, limit, 3000, () => w.at("not in the registry yet"));
      w.done();
      log.step("registry", set ? "ok" : "timeout", set ? "set" : "not_signed");
      console.log(set ? `the registry has it: revision ${set.profile.revision}` : `not in the registry yet: grain show --slug ${slug}${r.flags} says when it is`);
      return set ? 0 : 1;
    }
    case "support": {
      // Each side takes its own flags: none of the other's is ever silently ignored.
      const holderSide = positional[0] === "consent";
      const others = (holderSide ? ["consent", "clear", "profile"] : ["slug", "owner", "out"]).filter((f) => flags.has(f));
      if (others.length > 0) {
        throw new UsageError(`${others.map((f) => `--${f}`).join(", ")}: ${holderSide ? "grain support <contact>'s" : "grain support consent's"}, not this command's`);
      }
      if (holderSide) {
        // The holder's side: the key stays in the environment, the consent (public) goes to a file for the owner.
        const slug = typeof flags.get("slug") === "string" ? (flags.get("slug") as string) : readManifest(manifestPath).manifest.slug;
        const given = flags.get("owner");
        const r = reach();
        const { consent, address, status } = await holderConsent({
          slug, owner: typeof given === "string" ? ownerAccountOf(given) : undefined, node: r.node, env: process.env,
        });
        log.onNetwork(status.network);
        const out = text(flags, "out", "support-consent.json");
        writeFileSync(out, JSON.stringify(consent, null, 2) + "\n");
        log.step("consent", "ok", "signed");
        console.log(`${out}: the consent of ${address} to answer for ${slug} of the owner ${consent.owner.slice(0, 16)}… on ${status.network} ` +
          `(${status.genesis.slice(0, 16)}…); public, nothing secret in it`);
        console.log(`next, the owner: grain support ${address} --consent ${out} in the app's project, then grain profile`);
        return 0;
      }
      if (positional.length > 1) throw new UsageError("grain support <contact>: one contact (grain support consent signs a consent)");
      const projectDir = dirname(resolve(manifestPath));
      const path = text(flags, "profile", join(projectDir, CONNECT_FILE));
      const value = readConnectFile(path);
      if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${path}: an object of the Connect profile's fields`);
      const fields = value as Record<string, unknown>;
      const typed = positional[0];
      if (flags.get("clear") === true) {
        if (typed !== undefined) throw new UsageError("grain support <contact> or --clear, not both");
        writeFileSync(path, JSON.stringify(withSupport(fields, null, null), null, 2) + "\n");
        log.step("support", "ok", "cleared");
        console.log(`${path}: no support contact; next: grain profile sets it in the registry`);
        return 0;
      }
      if (typed === undefined) {
        const now = typeof fields.support === "string" ? fields.support : null;
        console.log(now === null ? `${path}: no support contact (grain support <contact> names one)` : `${path}: support ${now} (${supportKind(now) ?? "not a contact any format takes"})`);
        return 0;
      }
      const slug = readManifest(manifestPath).manifest.slug;
      const contact = contactOf(typed);
      const consentPath = flags.get("consent");
      if (consentPath === true) throw new UsageError("--consent F: the file its holder's consent is in (grain support consent writes one)");
      if (consentPath !== undefined && contact.form !== "address") throw new UsageError("--consent goes with a Saltix address: a link, an e-mail address or a username needs none");
      let reached: Reach | null = null;
      const { consent, said } = await supportFor({
        contact, slug, env: process.env,
        consent: consentPath === undefined ? undefined : readFileSync(consentPath, "utf8"),
        node: () => (reached ??= reach()).node,
      });
      writeFileSync(path, JSON.stringify(withSupport(fields, contact, consent), null, 2) + "\n");
      log.step("support", "ok", contact.form);
      console.log(said);
      console.log(`${path}: support ${contact.text}${consent ? " with its holder's consent" : ""} (version ${contact.form === "address" ? 2 : 1}); next: grain profile sets it in the registry`);
      return 0;
    }
    case "connect-profile": {
      // A site of the network carries its profile in its bundle, and none is asked of the internet (67-sites §5).
      const ofNetwork = typeof flags.get("origin") === "string" && siteAddress(await chainModule(), flags.get("origin") as string) !== null;
      const out = text(flags, "out", ofNetwork ? `public/${SITE_PROFILE}` : SITE_PROFILE);
      const given = flags.get("revision");
      if (given !== undefined && (typeof given !== "string" || !/^[1-9][0-9]{0,9}$/.test(given) || Number(given) > 0xffff_ffff)) {
        throw new UsageError("--revision N: 1 or more, above the one the site serves now");
      }
      const site = await siteProfile({
        value: readConnectFile(text(flags, "profile", CONNECT_FILE)),
        origin: typeof flags.get("origin") === "string" ? (flags.get("origin") as string) : undefined,
        name: typeof flags.get("name") === "string" ? (flags.get("name") as string) : undefined,
        category: typeof flags.get("category") === "string" ? (flags.get("category") as string) : undefined,
        revision: typeof given === "string" ? Number(given) : undefined,
        served: ofNetwork ? async () => 0 : flags.get("offline") === true ? async () => null : (origin) => servedSiteRevision(origin),
        previous: out,
        owner: typeof flags.get("owner") === "string" ? (flags.get("owner") as string) : undefined,
      }, readKey(text(flags, "key")));
      mkdirSync(dirname(resolve(out)), { recursive: true });
      writeFileSync(out, JSON.stringify(site, null, 2) + "\n");
      const origin = "site" in site.profile.subject ? site.profile.subject.site.origin : "";
      console.log(`${out}: revision ${site.profile.revision}, owner account ${site.profile.owner}`);
      console.log(ofNetwork
        ? "a file of the site: grain publish brings it with the next version, and Saltix reads it there before a sign-in"
        : `serve it at ${wellKnownOf(origin)} as application/json, with no redirect: Saltix reads it before a sign-in (docs/connect.md)`);
      return 0;
    }
    case "faucet": {
      const given = flags.get("address");
      return faucetRun(dirname(resolve(manifestPath)), { ...(typeof given === "string" ? { address: given } : {}), keyPath }, all("relay"),
        flags.get("wait") === true, log, (line) => console.log(line));
    }
    case "help": {
      if (topic === undefined) {
        console.log(HELP);
        return 0;
      }
      const part = helpFor(HELP, topic);
      if (part === null) throw new UsageError(`no command "${topic}" (grain help lists them)`);
      console.log(part);
      return 0;
    }
    case "version": {
      const { name, version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { name: string; version: string };
      console.log(`grain ${version} (${name})`);
      return 0;
    }
    default:
      throw new UsageError(`no command "${command}" (grain help lists them)`);
  }
}

/** This tool's version, for the steps' log. */
const toolVersion = (): string => {
  try {
    return (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
  } catch {
    return "unknown";
  }
};

/** Whether a signal is the command's own way to end (`grain dev` serving), rather than a run cut short. */
let stopsOk = false;

const argv = process.argv.slice(2);
let commandName = "other";
try {
  commandName = parse(argv).command;
} catch {
  // A misuse is still logged, as "other": main says what was wrong.
}
const log = new DevLog(process.cwd(), commandName, toolVersion());
// Stopped by Ctrl-C, SIGTERM or a closed terminal, however it was launched (`npx grain`, `npm run`, the command itself):
// the log's last line says so (a server stopped, or a wait given up), and the exit status is the shell's for that signal.
endOnSignals(log, () => stopsOk);
main(argv, log).then((code) => {
  log.end(code);
  if (code !== 0) process.exitCode = code;
}, (e) => {
  // A relay given that cannot be one is a configuration to fix, as a server's setup is (EX_CONFIG): never retried.
  const exit = e instanceof UsageError ? 2 : e instanceof ChainRelayRefused ? EXIT_CONFIG : 1;
  log.end(exit, reasonOf(e));
  console.error(`error: ${(e as Error).message}`);
  process.exitCode = exit;
});

