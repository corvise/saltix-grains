// The AGENTS.md every `grain init` project gets says what the SDK and its guide for agents say: the full-screen rule,
// a link to docs/agents/app.md, and the thirteen rules every app follows, each as the server `grain init --chat` makes
// and the SDK's guide have it, so the three never drift apart.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { CHAT_UNASKED_PER_DAY, CHAT_UNASKED_TEAM_PER_DAY } from "@saltix/grain-server";
import { APP_GUIDE, CARDS_GUIDE, FULL_SCREEN_RULE, HOW_IT_WORKS, PROTOCOL_DOCS, agentsMd, appRules, chatReadme, readme } from "../dist/template.js";
import { chatServer } from "../dist/chat-template.js";
import { siteReadme } from "../dist/site.js";

const guide = readFileSync(new URL("../../../docs/agents/app.md", import.meta.url), "utf8");
const server = chatServer("coach");

test("every project's AGENTS.md links the SDK's guide and keeps the rules, a page's and a chat-only app's", () => {
  assert.equal(APP_GUIDE, "https://github.com/corvise/saltix-grains/blob/main/docs/agents/app.md");
  for (const chat of [false, true]) {
    const text = agentsMd("coach", chat);
    assert.ok(text.includes(FULL_SCREEN_RULE), "the full-screen rule, word for word");
    assert.ok(text.includes(`](${APP_GUIDE})`), "the guide, by its address: a project has no copy");
    assert.ok(text.includes(`](${APP_GUIDE}#the-rules-every-app-follows)`));
    assert.ok(text.includes(appRules), "the thirteen rules");
    assert.ok(text.includes("`connect.json`"), "the Connect profile is in the project");
    assert.ok(text.includes("--saltix-controls-width"), "and the full-screen ones");
    // Where to start: how it works (by its address), then the steps, never a key pasted.
    const start = text.slice(text.indexOf("## Start here"), text.indexOf("## The one rule to keep"));
    assert.ok(start.includes(`](${HOW_IT_WORKS})`), "how a mini-app works, first");
    assert.ok(start.indexOf(`](${HOW_IT_WORKS})`) < start.indexOf("1. `npx grain status`"), "before the steps");
    assert.match(start, /never a key pasted by the user/);
  }
  assert.equal(HOW_IT_WORKS, "https://github.com/corvise/saltix-grains/blob/main/docs/how-it-works.md");
  assert.ok(existsSync(new URL("../../../docs/how-it-works.md", import.meta.url)), "and the SDK has that page");
  assert.match(agentsMd("coach", true), /`server\.mjs`/);
  assert.match(agentsMd("coach", true), /`npm start`/);
  assert.match(agentsMd("coach", false), /`npx grain dev`/);
  // A page's project leads with a page's path: no pairing to do, the simulator and its check, publishing; the frame's
  // rules before the server's, which wait until the app has a server.
  const page = agentsMd("dice", false);
  const pageStart = page.slice(page.indexOf("## Start here"), page.indexOf("## The one rule to keep"));
  for (const words of ["`not_needed`", "`npx grain dev --check --tap`", "`npx grain publish`", "`npx grain publish --key owner.key`", "`npx grain faucet --wait`"]) {
    assert.ok(pageStart.includes(words), `a page's first steps: ${words}`);
  }
  // `npx grain dev` alone is a server that never returns: an agent runs it in the background, or checks with --check.
  assert.match(pageStart.replace(/\s+/g, " "), /`npx grain dev` alone is a server that runs until Ctrl-C, .*a coding agent runs it in the background \(and stops it after\), or not at all/);
  assert.match(page.replace(/\s+/g, " "), /It is a server: it runs until Ctrl-C .*, so a coding agent runs it in the background, or not at all, and checks with `--check`, which exits/);
  // And the SDK's own quick path: no bare `npx grain dev` among its steps, and the same words.
  const root = readFileSync(new URL("../../../AGENTS.md", import.meta.url), "utf8");
  const quick = root.slice(root.indexOf("## Quick path: a page-only app"), root.indexOf("## Start here: Saltix's brief"));
  assert.ok(quick.includes("npx grain dev --check --tap"));
  assert.doesNotMatch(quick, /^npx grain dev +#/m, "a step that never returns");
  // Wherever else its line stands among a site's commands, it says that it is a server.
  const sites = readFileSync(new URL("../../../docs/protocol/sites.md", import.meta.url), "utf8");
  for (const text of [sites, siteReadme("my_shop")]) {
    assert.match(text, /^npx grain dev +# .*: a server until Ctrl-C \(an agent: in the background\)$/m);
  }
  assert.match(quick.replace(/\s+/g, " "), /`npx grain dev` without `--check` is a server.*A coding agent runs it in the background \(and stops it after\), or not at all/);
  // One rule for --key: after the first publish, no page names owner.key on an owner's call.
  for (const text of [page, root, guide]) assert.doesNotMatch(text, /grain (access|profile)[^`\n]*--key owner\.key/);
  assert.ok(!pageStart.includes(".grain/pair.html"), "nothing to pair for a page alone");
  assert.ok(page.indexOf("## The page's frame") < page.indexOf("## The rules every app follows"), "a page's rules first");
  assert.match(page, /A page alone keeps rules 9 to 13 and the frame's rules above; rules 1 to 8 are for the app's server/);
  const chatProject = agentsMd("coach", true);
  assert.ok(chatProject.indexOf("## The rules every app follows") < chatProject.indexOf("## The page's frame"), "a chat's server rules first");
  assert.ok(chatProject.slice(chatProject.indexOf("## Start here"), chatProject.indexOf("## The one rule")).includes(".grain/pair.html"));
  assert.equal([...appRules.matchAll(/^\d+\. \*\*/gm)].length, 13);
  // An app is written by its address, and nowhere as @name: the rule, the guide and the SDK's own page say so, and
  // no project's words, a page's, a chat's or a site's, write its app with an @.
  for (const text of [appRules, guide, root]) {
    assert.match(text.replace(/\s+/g, " "), /An app is written by its address/);
    assert.match(text, /`appAddress\(slug\)`/);
    assert.match(text, /`appLink\(slug\)`/);
    assert.match(text.replace(/\s+/g, " "), /Never write (the|an) app as `@my_shop`/);
  }
  for (const text of [page, chatProject, readme("coach"), chatReadme("coach"), siteReadme("coach")]) assert.doesNotMatch(text, /@(coach|dice|<slug>)/, "an app with an @");
  assert.match(page, /people open the app at its address, `dice\.salt`/);
  assert.match(appRules, /\*\*Each person's data is the person's, in their own cloud\.\*\*/);
});

test("a project's AGENTS.md and README send a reader to the SDK's protocol pages, never to the protocol's repository", () => {
  // The protocol's repository is private: a project links the SDK's public account of it, page by page.
  assert.equal(PROTOCOL_DOCS, "https://github.com/corvise/saltix-grains/blob/main/docs/protocol");
  const page = (text) => [...text.matchAll(/\]\(https:\/\/github\.com\/corvise\/saltix-grains\/blob\/main\/(docs\/protocol\/[A-Za-z-]+\.md)\)/g)].map((m) => m[1]);
  const named = [...page(agentsMd("coach", false)), ...page(agentsMd("coach", true)), ...page(readme("dice")), ...page(chatReadme("coach"))];
  assert.ok(named.includes("docs/protocol/README.md") && named.includes("docs/protocol/grain-chats.md"), named.join(" "));
  for (const path of named) assert.ok(existsSync(new URL(`../../../${path}`, import.meta.url)), `${path} is not in the SDK`);
  for (const text of [agentsMd("coach", true), readme("dice"), chatReadme("coach")]) {
    assert.doesNotMatch(text, /specs\/\d\d-|github\.com\/corvise\/saltix\//);
  }
});

test("the anchor the rules link to is the guide's heading", () => {
  assert.match(guide, /^## The rules every app follows$/m);
  assert.match(guide, /^## A developer key made before pairing is a secret, and retired$/m);
});

test("(a) the key: where server.mjs reads it, where the guide keeps it, never on the command line", () => {
  for (const where of ["`SALTIX_APP_KEY`", "`SALTIX_APP_KEY_FILE`", "`app.key`", "(umask 077 && cat > app.key)"]) {
    assert.ok(appRules.includes(where), where);
    assert.ok(guide.includes(where.replace(/`/g, "")) || guide.includes(where), `the guide: ${where}`);
  }
  // server.mjs reads them through the SDK (appKeyFromEnvironment: SALTIX_APP_KEY, SALTIX_APP_KEY_FILE, app.key beside it),
  // which refuses to start without one and says to run grain pair.
  assert.match(server, /appKeyFromEnvironment\(\{ dir: fileURLToPath\(new URL\("\.", import\.meta\.url\)\) \}\)/);
  assert.doesNotMatch(server, /process\.env\.SALTIX_APP_KEY/, "one reader of the key: the SDK's");
  assert.match(appRules, /never from the command line/);
  assert.match(guide, /Never put it on a command line/);
  // The key is paired, never copied: status first, pair with the command from the app's page, show the QR code, never
  // ask for a key, a token or an address the person did not give.
  for (const text of [appRules, guide, agentsMd("coach", true), agentsMd("coach", false)]) {
    assert.match(text, /grain status/);
    assert.match(text, /grain pair/);
  }
  for (const text of [appRules, guide, agentsMd("coach", true)]) assert.match(text, /--app <slug> --owner <address>\s+--genesis <16 hex>|--app <slug> --owner <address> --genesis <16 hex>/);
  assert.match(appRules, /Never ask the\s+user to paste, type or send a key, nor for an address they did not\s+give you/);
  assert.match(guide, /Never ask the user to paste/);
  assert.match(guide, /\*\*Never ask the person for a key, a token or an address they did not give\s+you\*\*/);
  assert.match(agentsMd("coach", true), /\*\*Never ask the\s+user for a key, a token or an address they did not give you\*\*/);
  assert.doesNotMatch(appRules + guide + agentsMd("coach", true), /--accept|SGP1/, "nothing of version 1's exchange");
  assert.match(agentsMd("coach", true), /## Start here, every session/);
  // One app, one key, one program: never the example or a second program on a key, never another app's key or slug.
  assert.match(appRules, /\*\*One app, one key, one program\*\*/);
  assert.match(guide, /\*\*One app, one key, one program\.\*\*/);
  for (const text of [appRules, guide]) {
    assert.match(text.replace(/\s+/g, " "), /Never run the SDK's example( \(`npm run example`\))? or another program with/);
    assert.match(text.replace(/\s+/g, " "), /two programs on one key both answer in its chat/);
  }
});

test("(b) the spec's version: raised with every change, as the guide says", () => {
  assert.match(appRules, /Raise `chat\.json`'s `version` with every change of it/);
  assert.match(guide, /\*\*Raise `version` with every change\.\*\* Saltix takes a spec only when its version is higher/);
  assert.match(guide, /A spec changed under the same version reaches nobody, and nothing says so/);
  assert.match(appRules, /a spec changed under the same version reaches nobody, and nothing\s+says so/);
  assert.match(appRules, /refuses to start on one changed under the same\s+version \(exit 78/);
  assert.match(guide, /refuses to start \(78,\s+`chat_spec_changed_under_version`\)/);
  // An app made in Saltix holds a starting spec of version 1: a developer key's server serves 2 or more.
  assert.match(appRules, /refuses\s+to start on 1: `chat_spec_version_starter`/);
  assert.match(guide, /refuses to start on 1,\s+`chat_spec_version_starter`/);
});

test("(c) the unasked budget: the SDK's numbers", () => {
  assert.equal(CHAT_UNASKED_PER_DAY, 10);
  assert.equal(CHAT_UNASKED_TEAM_PER_DAY, 100);
  assert.match(appRules, /10 per user in any 24\s+hours \(100 to a member of the app's team\)/);
  assert.match(guide, /10 per user in any 24 hours\*\* \(100 to a\s+member of your team\)/);
  assert.match(appRules, /`ChatBudgetSpent`/);
  assert.match(guide, /throw `ChatBudgetSpent` past it/);
});

test("(d) state: STATE_DIRECTORY, where server.mjs keeps its store", () => {
  assert.match(server, /fileChatStore\(join\(process\.env\.STATE_DIRECTORY \|\| "\.", "chat\.store\.json"\)\)/);
  assert.match(appRules, /`STATE_DIRECTORY`/);
  assert.match(appRules, /`StateDirectory=`/);
  assert.match(guide, /STATE_DIRECTORY/);
});

test("(e) a key that cannot work exits with 78, anything else with 1", () => {
  assert.match(server, /const DEAD_KEY = 78;/);
  assert.match(server, /onStop: \(\) => process\.exit\(DEAD_KEY\)/);
  assert.match(server, /process\.exit\(setupCannotWork\(e\) \? DEAD_KEY : 1\)/);
  assert.match(appRules, /Exit with status 78 when the key cannot work/);
  for (const why of ["another network's", "`chat.json` changed under a version served", "`ChatSetupError`"]) assert.ok(appRules.includes(why), why);
  assert.match(appRules, /`RestartPreventExitStatus=78`/);
  assert.match(guide, /RestartPreventExitStatus=78/);
});

test("(f) payments: the SDK's calls, to the owner only, delivered on the chain's word, as the guide says", () => {
  for (const call of ["`chat.invoice`", "`chat.paymentOf`"]) {
    assert.ok(appRules.includes(call), call);
    assert.ok(guide.includes(call), `the guide: ${call}`);
  }
  assert.match(appRules, /pays the app's\s+owner and nobody else/);
  assert.match(guide, /a registered key's invoice pays the owner/);
  assert.match(appRules, /never on the page's or the user's word/);
  assert.match(guide, /never deliver on the page's or the user's word/i);
  assert.match(appRules, /Saltix 0\.1\.53 and older/);
});

test("(g) cards: the standard's rules, the lint the guide names, and the page they link to", async () => {
  const { assertCardStandard, CARD_LIMITS, card } = await import("@saltix/grain-server");
  const cards = readFileSync(new URL("../../../docs/agents/cards.md", import.meta.url), "utf8");
  assert.equal(CARDS_GUIDE, "https://github.com/corvise/saltix-grains/blob/main/docs/agents/cards.md");
  assert.ok(appRules.includes(`](${CARDS_GUIDE})`));
  assert.match(appRules, /at most 6 actions, labels of at most 18 characters/);
  assert.equal(CARD_LIMITS.actions, 6);
  assert.equal(CARD_LIMITS.label, 18);
  assert.match(cards, /At most 6 actions, 3 rows; labels at most 18 characters/);
  assert.match(guide, /`assertCardStandard\(card,\s+spec\)`/);
  assert.throws(() => assertCardStandard(card().text("x").reply("A label far longer than eighteen")), /label/);
});

test("(h) tests: the template's test runs on the SDK's harness, as the rules and the guide say", async () => {
  const { chatTest, chatHandlers } = await import("../dist/chat-template.js");
  assert.match(chatTest("coach"), /import \{ testChat \} from "@saltix\/grain-server\/testing";/);
  assert.match(chatTest("coach"), /import \{ handlers \} from "\.\.\/chat\.mjs";/);
  assert.match(chatHandlers("coach"), /export function handlers\(chat\)/);
  assert.match(server, /import \{ handlers \} from "\.\/chat\.mjs";/);
  assert.match(server, /^handlers\(chat\);$/m);
  assert.match(appRules, /Test every command end to end\*\* with `testChat`/);
  assert.match(agentsMd("coach", true), /`npm test`/);
  assert.match(guide, /testChat/);
});

test("(i) the Connect profile: every app ships one and asks only for what it uses, as the guide says", async () => {
  const { lintConnect } = await import("../dist/connect.js");
  assert.equal(typeof lintConnect, "function");
  assert.match(appRules, /Ship a complete Connect profile, and ask only for what the app uses/);
  for (const words of ["`connect.json`", "a tagline that says what the app is", "highlights that are facts", "for how long", "`address` or `storage`", "`grain profile`"]) {
    assert.ok(appRules.includes(words), words);
  }
  assert.match(guide, /^## The Connect profile: `connect\.json`$/m);
  assert.match(guide, /\*\*Connect profile\*\*: every app ships a complete one/);
  assert.match(guide, /asks only for what it uses/);
});

test("(j) check first, then render: the splash, the gate and the server's check, as the guide and the template have them", async () => {
  const { GATE_RULE, SPLASH_ATTRIBUTE } = await import("../dist/pages.js");
  const { indexHtml, appJs } = await import("../dist/template.js");
  assert.match(appRules, /\*\*Check first, then render\.\*\*/);
  for (const words of [`\`${SPLASH_ATTRIBUTE}\``, "`grain.signIn({ url })`", "`gateOf(signIn, TEAM)`", "`SignIns`", "`signInAnswer`", `\`${GATE_RULE}\``,
    "never what they may do", "update Saltix", "`ChatMemberUnchecked`"]) {
    assert.ok(appRules.includes(words), words);
    assert.ok(guide.includes(words), `the guide: ${words}`);
  }
  assert.match(guide, /^## A page for some people only: check first, then render$/m);
  assert.match(appRules, /`ChatMemberUnchecked`[^.]*503/);
  assert.match(guide, /`ChatMemberUnchecked`[^.]*503/);
  // The template with --sign-in is the pattern: a splash in the HTML, the gate in the script.
  assert.ok(indexHtml("Dice", true).includes(SPLASH_ATTRIBUTE));
  for (const words of ["grain.signIn(", "gateOf(", "[data-grain-splash]"]) assert.ok(appJs("dice", true).includes(words), words);
  // A page that works on its own (grain init's default) needs no gate: no splash, no sign-in, its UI at once.
  assert.ok(!indexHtml("Dice").includes(SPLASH_ATTRIBUTE));
  for (const words of ["signIn", "gateOf", "SIGN_IN"]) assert.ok(!appJs("dice").includes(words), words);
  // Outside Saltix both show the app's address, as the link that carries it, never a manifest at the page's own origin, which a sealed page
  // (served from the phone) has none of.
  for (const signIn of [false, true]) {
    assert.match(appJs("dice", signIn), /link\.href = appLink\(SLUG\);/);
    assert.match(appJs("dice", signIn), /const SLUG = "dice";/);
    assert.doesNotMatch(appJs("dice", signIn), /walletLink|well-known/);
  }
});

test("(k) people's names: Saltix gives an app none, as the guide says", () => {
  assert.match(appRules, /\*\*Name people only by what they gave the app\.\*\*/);
  for (const words of ["Saltix gives an app nobody's name", "09-relay §1.5", "`ask.key`", "`ask.member`", "`grain.requestAddress`", "Never show a key as a name"]) {
    assert.ok(appRules.includes(words), words);
    assert.ok(guide.includes(words), `the guide: ${words}`);
  }
});

test("(l) the frame's variables, the splash and the band, as the SDK does them: in every AGENTS.md and the guide", async () => {
  const { fullScreenRules } = await import("../dist/template.js");
  const agents = readFileSync(new URL("../../../AGENTS.md", import.meta.url), "utf8");
  const flat = (text) => text.replace(/\s+/g, " ");
  for (const [where, text] of [["the project's AGENTS.md", fullScreenRules], ["AGENTS.md", agents], ["the guide", guide]]) {
    // grain.layout() fills in below Saltix's own values, and an inline value on :root would beat them.
    assert.match(flat(text), /Never write (these|those|them) (variables )?into `:root`'s inline style/, `${where}: no inline variables`);
    // grain.ready() does not hold Saltix's splash, which goes once the page has loaded.
    assert.match(flat(text), /`grain\.ready\(\)` neither holds nor hides it/, `${where}: ready()`);
    // The band: setHeader until the next call, else an opaque theme-color whose media matches, read again on a theme change.
    assert.match(flat(text), /`grain\.setHeader`[^.]*until the next call/, `${where}: setHeader holds`);
    assert.match(flat(text), /whose `media` matches and which is (a valid, )?(an )?opaque/, `${where}: the theme-color Saltix takes`);
    assert.match(flat(text), /when the theme changes/, `${where}: read again when the theme changes`);
  }
  for (const text of [agents, guide]) assert.match(flat(text), /`stop\(\)`/);
  assert.match(flat(fullScreenRules), /takes them away on `stop\(\)`/);
  // The card standard's first rule, the way the example keeps it.
  assert.match(flat(appRules), /a status first \(build the card with it first/);
  assert.match(flat(guide), /a status first \(build the card with it first/);
});

test("(m) support: every project's AGENTS.md says who answers users, as the SDK's AGENTS.md and the guide do", async () => {
  const { supportSection, SUPPORT_GUIDE } = await import("../dist/template.js");
  const agents = readFileSync(new URL("../../../AGENTS.md", import.meta.url), "utf8");
  assert.equal(SUPPORT_GUIDE, "https://github.com/corvise/saltix-grains/blob/main/docs/support.md");
  assert.ok(existsSync(new URL("../../../docs/support.md", import.meta.url)), "the guide the section links");
  assert.ok(supportSection.includes(`](${SUPPORT_GUIDE})`));
  for (const chat of [false, true]) {
    const text = agentsMd("coach", chat);
    assert.ok(text.includes(supportSection), "the section, word for word");
    assert.ok(text.indexOf("## Support for your app") < text.indexOf("## The rules every app follows"), "before the rules that name it");
  }
  const flat = (text) => text.replace(/\s+/g, " ");
  for (const [where, text] of [["a project's AGENTS.md", supportSection], ["AGENTS.md", agents], ["the guide", guide]]) {
    for (const words of ["npx grain support <contact>", "SALTIX_SUPPORT_KEY=… npx grain support consent --slug <slug>", "examples/support-agent",
      "protocol version 9", "grain bind --handle @name --slug <slug>", "consent"]) {
      assert.ok(flat(text).includes(words), `${where}: ${words}`);
    }
  }
  assert.match(agents, /^## Support for your app$/m);
  assert.match(flat(appRules), /Its `support` names who answers users \(`grain support`, \*Support for your app\*\)/);
  // A key never comes from a file: the agent's from the environment, as the app's own key never from a command line.
  for (const text of [supportSection, agents]) assert.match(flat(text), /the key from the environment, never a file|from the environment, never a file/);
});

test("(n) an agent that keeps the program: every project's AGENTS.md says it word for word, as the SDK's AGENTS.md and the guide do", async () => {
  const { agentSection, APP_GUIDE } = await import("../dist/template.js");
  const agents = readFileSync(new URL("../../../AGENTS.md", import.meta.url), "utf8");
  assert.ok(agentSection.includes(`](${APP_GUIDE}#an-agent-that-keeps-your-program)`));
  assert.match(guide, /^## An agent that keeps your program$/m, "the anchor the section links to");
  assert.match(agents, /^## An agent that keeps your program$/m);
  for (const chat of [false, true]) {
    const text = agentsMd("coach", chat);
    assert.ok(text.includes(agentSection), "the section, word for word");
    assert.ok(text.indexOf("## An agent that keeps your program") < text.indexOf("## The rules every app follows"));
  }
  const flat = (text) => text.replace(/\s+/g, " ");
  for (const [where, text] of [["a project's AGENTS.md", agentSection], ["AGENTS.md", agents], ["the guide", guide]]) {
    for (const words of [
      "agentNews(text)", "agentTools(", "guests: true", "{ kind: \"guest\", address, agent }", "{ kind: \"app_user\", program, user }",
      "agentAnswer({ text, user, lang })", "owner_only", "no_agent", "\"ai\": true", "48-agents §18–§20", "never the arguments'",
      "anything a stranger sent",
    ]) {
      assert.ok(flat(text).includes(words), `${where}: ${words}`);
    }
  }
});
