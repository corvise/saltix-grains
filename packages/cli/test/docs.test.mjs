// What the README says of the tools holds: every command of the help is in its table, and the development server
// reads a node where a node listens by default.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const help = spawnSync("node", [fileURLToPath(new URL("../dist/main.js", import.meta.url)), "help"], { encoding: "utf8" }).stdout;

test("the README shows every command the help lists", () => {
  const commands = [...new Set([...help.matchAll(/^ {2}grain ([a-z][a-z-]*)/gm)].map((m) => m[1]))].filter((c) => c !== "help");
  assert.ok(commands.length >= 15, commands.join(" "));
  const readme = read("README.md");
  for (const c of commands) assert.ok(readme.includes(`grain ${c} `), `the README never shows grain ${c}`);
});

test("npm run dev reads a node at a node's own default port, as the README says", () => {
  // 08-node §5: `--rpc` listens on 127.0.0.1:30334 unless told otherwise.
  const dev = /process\.env\.NODE_RPC \?\? "([^"]+)"/.exec(read("scripts/dev.mjs"))[1];
  assert.equal(dev, "http://127.0.0.1:30334");
  assert.match(read("README.md"), /`NODE_RPC` \(default `http:\/\/127\.0\.0\.1:30334`/);
  for (const doc of ["README.md", "docs/first-app.md", "docs/chats.md", "scripts/dev.mjs"]) {
    assert.doesNotMatch(read(doc), /30734/, `${doc}: no node listens on 30734`);
  }
});

test("every page names the test network by the kind this release is of", () => {
  // The release's pins say it (chain-pins.ts), and so do the network's relays: a site that names another kind is
  // refused at its first code. The pages said `devnet` for a month after the network became of the testnet kind.
  const [, kind] = /export const NETWORK = "([a-z]+)";/.exec(read("packages/server/src/chain-pins.ts"));
  const prefix = { mainnet: "salt", testnet: "tsalt", devnet: "dsalt" }[kind];
  const pages = readdirSync(new URL("docs", root), { recursive: true }).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`);
  // What was found and decided then stays as it was written: the record of the developer experience, and the SDK's own.
  const records = ["docs/devex.md", "docs/agents/sdk.md"];
  let named = 0;
  for (const page of ["README.md", "AGENTS.md", ...pages.filter((f) => !records.includes(f)), "packages/connect/example/server.mjs"]) {
    const text = read(page);
    for (const [said, of] of text.matchAll(/(?:network"?: ?"|SALTIX_NETWORK \?\? ")(mainnet|testnet|devnet)"/g)) {
      // The three kinds in a row are a form's, not a setting.
      if (text.includes(`${said}, "testnet" or "devnet"`)) continue;
      named++;
      assert.equal(of, kind, `${page}: ${said}`);
    }
    for (const [address, of] of text.matchAll(/(?<![a-z])([td]?salt)1(?:…|q\w*…)/g)) {
      // Where every network's prefix is listed, each is right.
      if (/`salt1/.test(text.split("\n").find((line) => line.includes(address)))) continue;
      assert.equal(of, prefix, `${page}: ${address}`);
    }
  }
  assert.ok(named >= 9, `${named} settings read`);
});

test("a Connect grant a page opened is for showing an account; a server's login is the server-held mode, never a hosted check alone", () => {
  // Whoever holds a grant's bytes (anyone the page leaked them to, a relayed QR's other end) holds all it proves: it
  // carries no server's challenge, so a server that took it would sign in whoever copied it (19-connect §5, §8). A
  // server's login is §15's: the keys made at the server, `sid` its single-use nonce, spent once.
  const store = read("packages/connect/src/store.ts");
  assert.doesNotMatch(store, /server that checks it/i);
  assert.match(store, /for display only/i);
  const doc = read("docs/connect.md");
  assert.match(doc, /^## 5\. The two modes: the page's own, and the server-held$/m);
  assert.match(doc, /bearer/i);
  assert.match(doc, /nonce/i, "a server's own login needs a challenge of its own");
  assert.match(doc, /a server never takes a page's grant as a login/);
  assert.match(doc, /Never a hosted check as the only way/);
  assert.match(doc, /@saltix\/connect\/server/);
  assert.match(read("AGENTS.md"), /Connect\s+grant[^.]*display only/i);
  assert.match(read("AGENTS.md"), /never a hosted check\s+as the only way/i);
});

test("the pairing command alone leads an agent to the SDK, how it works first, and the brief Saltix copies never holds a key", () => {
  // The README's first line is what an agent handed only the command finds first: where to start, and what to show; a
  // developer key made before pairing is named too, and where it goes.
  const readme = read("README.md").split("\n").slice(0, 6).join("\n").replace(/\s+/g, " ");
  assert.match(readme, /Got a command starting with `grain pair --app`\? It is the pairing command from a Saltix mini-app's page — start with \[docs\/how-it-works\.md\]\(docs\/how-it-works\.md\) and \[AGENTS\.md\]/);
  assert.match(readme, /AGENTS\.md#start-here-saltixs-brief-or-the-pairing-command/);
  assert.match(readme, /keep the key in `app\.key`, never in a chat or a commit, and pair a server in its place/);

  // AGENTS.md sends a reader to how-it-works.md before any other page, then its first steps: the decision table, the
  // app's own project — a page, which is what the network holds —, grain status first, the pairing shown and waited
  // for, each version published by its owner's confirmation and nothing paid from the computer, the key's public
  // parts only, one app one key.
  const agents = read("AGENTS.md");
  const firstLink = /\]\((docs\/[^)#]+)/.exec(agents)[1];
  assert.equal(firstLink, "docs/how-it-works.md", "how it works is the first page AGENTS.md links");
  const steps = agents.slice(agents.indexOf("## Start here: Saltix's brief, or the pairing command"), agents.indexOf("## Building an app: safe by default"))
    .replace(/\s+/g, " ");
  for (const words of ["[Do I need a server?](docs/how-it-works.md#do-i-need-a-server)", "`npx grain init ../<slug> --slug <slug>`",
      "**this computer proposes, the owner confirms**", "**Build the page, and publish each version by its owner's confirmation**",
      "`npx grain publish`", "`.grain/publish.html`", "**Show the person the code and wait**", "**Nothing is paid from this computer**",
      "**The paired key is all an app's program needs to answer in the app's chat**",
      "**Pair it, every session from `grain status`**", "`npx grain pair`", "`.grain/pair.html`", "the 6-digit code, and wait",
      "**Add this server**", "`npx grain doctor`", "**Never ask the person to paste, type or send a key.**",
      "**Never ask the person for a key, a token or an address they did not give you**", "`--app`, `--owner`, `--genesis`",
      "**A developer key made in Saltix is retired.**",
      "What is retired is the key a person copied out of Saltix, not the file a server runs with",
      "so does `grain app-key make` on a test network with no phone", "never print, repeat, log or quote it",
      "`npx grain app-key --file app.key --offline`", "**One app, one key, one program.**",
      "Never run the SDK's example (`npm run example`) or any other program with the key of an app that already has a program",
      "never reuse another app's key or slug", "`(umask 077 && cat > app.key)`", "**Replace key**", "`npm start`",
      "[the lifecycle](docs/how-it-works.md#the-lifecycle-as-one-checklist)"]) {
    assert.ok(steps.includes(words), `AGENTS.md's first steps: ${words}`);
  }
  assert.ok(steps.indexOf("`grain status`") < steps.indexOf("`npx grain pair`") && steps.indexOf("`npx grain pair`") < steps.indexOf("`npx grain doctor`"),
    "status, then pair, then doctor");
  assert.ok(steps.indexOf("**Pair it, every session from `grain status`**") < steps.indexOf("**Build the page, and publish each version by its owner's confirmation**"),
    "paired first, then published");
  assert.ok(!steps.includes("Say hello"), "no first answer in a chat is promised: an app's chat is not on the network yet");

  // The brief, as Saltix copies it (the wallet's own test holds its text to this one, and the repository's docs check
  // holds this page's copy to that test's): placeholders, no key, and the whole way of an app made in Saltix — the
  // project, the pairing, the page, its publication confirmed on the phone.
  const doc = read("docs/first-app.md");
  const section = doc.slice(doc.indexOf("## Building with a coding agent"), doc.indexOf("## When something fails"));
  const brief = /```text\n([\s\S]*?)\n```/.exec(section)[1];
  assert.match(brief, /^Brief for a coding agent: build the Saltix mini-app "\{name\}" \(\{address\}\)\.$/m);
  // An app is written by its address: the brief writes it so wherever it says the app, and never as an account.
  assert.ok(brief.includes("- Its name on the network: {slug} (people open it at {address})"));
  assert.ok(!brief.includes("@{slug}"), "the app as an account");
  assert.ok(brief.includes("The app then opens in my Saltix at {address}."));
  assert.match(brief, /^Answer me in English: it is the language of my Saltix app\.$/m);
  assert.ok(brief.includes("Read first: docs/how-it-works.md"), "how it works first");
  assert.ok(brief.includes("no domain, hosting or certificate") && brief.includes("my account's key never leaves my phone"));
  assert.ok(brief.includes("This computer proposes each version, and I confirm it in Saltix."), "whose the app is, and why the computer only proposes");
  assert.ok(brief.includes("  git clone https://github.com/corvise/saltix-grains.git && cd saltix-grains"));
  assert.ok(brief.includes("  npx grain init ../{slug} --slug {slug} && cd ../{slug} && npm install"), "the app's own project: a page");
  assert.ok(brief.includes("no key ever passes through this chat") && brief.includes("Never ask me to paste, type or send a key."));
  // Pairing (24-app-studio §3a): grain status, then grain pair, whose QR code (or .grain/pair.html) and 6-digit code the
  // agent shows and waits.
  const pairAt = brief.indexOf("`npx grain pair --app {slug} --owner {owner} --genesis {genesis}`");
  assert.ok(pairAt > 0, "the command's three facts, as placeholders");
  assert.ok(brief.indexOf("Run `npx grain status` first") < pairAt);
  assert.ok(brief.includes("(also in .grain/pair.html) and a six-digit code") && brief.includes("Show me the QR code and the code, then wait"));
  // Publishing (12-grains §10): proposed one way at a time — in the app's chat, where its owner taps Review and
  // approve, or by a second QR code —; the command brings the files; nothing is paid here.
  const publishAt = brief.indexOf("run `npx grain publish`: it proposes the version to me one way, and says which");
  assert.ok(brief.includes("In the app's chat: tell me, and I open that chat in Saltix and tap Review and approve."));
  assert.ok(brief.includes("Or by a QR code (also in .grain/publish.html): show it to me, and I scan it with Saltix."));
  assert.ok(publishAt > pairAt, "paired first, then published");
  assert.ok(brief.indexOf("`npx grain dev`") > pairAt && brief.indexOf("`npx grain dev`") < publishAt, "the page is seen before it is published");
  assert.ok(brief.includes("brings the files to the network by itself") && brief.includes("Nothing is paid from this computer."));
  assert.ok(brief.includes("It may have a program too, which answers the app's chat while it runs with this computer's key (docs/chats.md)."));
  assert.ok(brief.includes("Payments, and a page's requests to its program, are not on this network yet."), "what the network does not hold is not promised");
  for (const gone of ["--chat", "npm start", "Say hello", "registry", "salt:grain/"]) assert.ok(!brief.includes(gone), `no ${gone} in the brief`);
  assert.ok(brief.includes("One app, one key"));
  assert.doesNotMatch(brief, /npm run example/, "never the example: its spec would outrank the project's");
  assert.doesNotMatch(brief, /salarium-app:1:[a-z]+:/, "no key, not even its start");
  assert.doesNotMatch(brief, /[0-9a-f]{32}/, "nothing as long as a secret");
  assert.ok(brief.split("\n").length <= 25, "short enough to paste");
  for (const path of ["docs/how-it-works.md", "AGENTS.md", "docs/first-app.md", "docs/agents/app.md"]) {
    assert.ok(existsSync(new URL(path, root)), `the brief names ${path}, which the SDK has`);
  }
  assert.ok(doc.includes("## When it does not start"), "the heading the brief sends a reader to");
  assert.ok(section.includes("`npx grain pair --new`") && section.includes("**Replace the other servers**"), "and what to do with a key that leaked");
});

test("how-it-works.md: the pieces, whether an app needs a server, and the lifecycle as one checklist", () => {
  const page = read("docs/how-it-works.md");
  for (const heading of ["## The pieces", "## Do I need a server?", "## The lifecycle, as one checklist", "## Publish a page", "## Run the program"]) {
    assert.ok(page.includes(`\n${heading}\n`), heading);
  }
  const flat = page.replace(/\s+/g, " ");
  // The program talks only outbound, and the owner's key signs what the chain holds.
  assert.ok(flat.includes("**connects out** to the network's relays over a WebSocket, which it finds by itself"));
  assert.ok(flat.includes("**no domain, no open port and no certificate**"));
  assert.ok(flat.includes("**The owner's key signs everything the chain holds of the app.**"));
  // What an app is on the network, and what is on it now: said before the pieces.
  assert.ok(page.indexOf("\n## The network today\n") > 0 && page.indexOf("\n## The network today\n") < page.indexOf("\n## The pieces\n"));
  assert.ok(flat.includes("**A mini-app there is a package on the network's nodes and a record on the chain**"));
  assert.ok(flat.includes("Nobody can switch it off"));
  // The table: what needs no program, what needs one.
  const table = page.slice(page.indexOf("## Do I need a server?"), page.indexOf("## The lifecycle"));
  const rows = table.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| The app") && !l.startsWith("|---"));
  const answers = rows.map((r) => r.split("|")[2].trim());
  assert.deepEqual(answers.filter((a) => a === "**No**").length, 3, "a page alone, users together live, and one that works on another network");
  assert.ok(answers.filter((a) => a === "**Yes**").length >= 5, answers.join(" "));
  assert.ok(rows[0].includes("a page that works on its own") && rows[0].includes("`grain.storage`"));
  for (const need of ["is a chat", "takes payments", "keeps state shared between users", "notifies users while the app is closed"]) {
    assert.ok(rows.some((r) => r.includes(need) && r.includes("**Yes**")), need);
  }
  // The checklist: eight steps in the order a project goes through them.
  const list = page.slice(page.indexOf("## The lifecycle"), page.indexOf("## Publish a page"));
  const steps = [...list.matchAll(/^(\d)\. \*\*([^*]+)\*\*/gm)].map((m) => [Number(m[1]), m[2]]);
  assert.deepEqual(steps.map(([n]) => n), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(steps.map(([, t]) => t), ["One app, one project, one key.", "Set up and pair.", "Build.",
    "Keep the standards.", "Try it.", "Publish.", "Run the program where it stays up", "Update and rotate."]);
  // What is not built yet says so.
  assert.match(list.replace(/\s+/g, " "), /by \*\*pairing\*\* \(Saltix 24-app-studio \[§3a\]/);
  assert.match(list.replace(/\s+/g, " "), /\*\*A developer key made in Saltix\*\* is retired: Saltix makes no new ones/);
  // What `grain init` names for the test network with no phone is not that key, and the page says so where it retires it.
  assert.match(list.replace(/\s+/g, " "), /\(`grain app-key make` is not that key: on a test network with no phone it writes `app\.key` for a server key file of this computer's own: \[No phone, test network\]\(#no-phone-test-network\)\.\)/);
  // A page needs no hosting: the network keeps its bundle, which grain publish puts there.
  assert.match(page.replace(/\s+/g, " "), /\*\*The network keeps the bundle\*\*: `grain publish` seals `public\/` and puts it from your computer straight into the Saltix network/);
  assert.doesNotMatch(page, /coming|will upload|needs a URL/i, "nothing about publishing is still to come");
  // What publishing does, in its order, and that nothing is paid for what would fail.
  const publish = page.slice(page.indexOf("## Publish a page"), page.indexOf("### Where the bundle goes")).replace(/\s+/g, " ");
  assert.deepEqual([...publish.matchAll(/(\d)\. \*\*([^*]+)\*\*/g)].map((m) => m[2]),
    ["The package.", "The name.", "The record, and its keeping.", "The bytes.", "The proof."]);
  for (const words of ["**Nothing is paid for what would fail.**", "**Run it again and it goes on.**", "**Nothing changed, nothing sent.**",
    "**Anyone may pay for any app's keeping**", "npx grain publish --key owner.key"]) assert.ok(publish.includes(words), words);
  // Nothing private: no server's address, no real key.
  assert.doesNotMatch(page, /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, "no IP address");
  assert.doesNotMatch(page, /salarium-app:1:[a-z]+:[0-9a-f]/, "no developer key");
});
