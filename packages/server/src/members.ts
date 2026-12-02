// Who a member's proof shows is behind a key an account uses in an app (Saltix 12-grains §5.1a, 24-app-studio §2a),
// asked of a view of the app's network (`AppView`). A page's sign-ins ask it with no chat started (`Members`), and a
// chat's server asks the same of its own record (`ChatServer.member`): one check, written once. Who signs for an
// account is the view's to say, never this module's.
import {
  type GrainAccess, type MemberProblem, type Rights, type SignedMemberProof, TEAM_ROLES, memberProofTimely, onTeam, rightsOf, rolesOf,
} from "./member.js";
import { chainFailure } from "./chain.js";
import type { AppView, ProofAsked } from "./network.js";
import { ROLES, type RegisteredGrain } from "./registry.js";

/** Who may use an app, as its record has it: open to all unless the record says its members' alone. */
export const accessOf = (g: RegisteredGrain): GrainAccess => ({ owner: g.owner, public: g.public !== false, members: g.members ?? [] });

/** A member of the grain's team, as the registry names it now. */
export interface TeamMember {
  /** The account id, hex. */
  account: string;
  /** Whether it is the grain's owner (who has every role). */
  owner: boolean;
  /** A bit set of `ROLES`. */
  roles: number;
  /** Their address in the grain, from the proof their wallet sent in its hello (22-grain-chats §3a) or with a request;
   *  null until it has, and the app cannot reach them before. */
  address: string | null;
}

/**
 * An app's team as its record names it (24-app-studio §2a): its owner, who has every role, then the members who
 * develop or view it; a member who only uses the app is not on its team. `known` gives each account's address in the
 * app where its wallet has told it (a chat's server learns them; a server with no chat knows none).
 */
export function teamOf(g: RegisteredGrain, known: Readonly<Record<string, string>> = {}): TeamMember[] {
  const members = accessOf(g).members.filter((m) => (m.roles & TEAM_ROLES) !== 0);
  return [
    { account: g.owner, owner: true, roles: ROLES.user | ROLES.developer | ROLES.viewer, address: known[g.owner] ?? null },
    ...members.map((m) => ({ account: m.account, owner: false, roles: m.roles, address: known[m.account] ?? null })),
  ];
}

/** Who a sign-in's member proof shows signs in (12-grains §5.1a): the account and its roles when the proof checks for
 *  someone the grain counts, with their rights; otherwise no account, `none`, and why. */
export interface SignInMember {
  /** The account id, hex; null when no proof checked. */
  account: string | null;
  /** A bit set of `ROLES` (the owner has every role); 0 when no proof checked. */
  roles: number;
  rights: Rights;
  /** Why the proof sent was not taken; null when it was, or when none was sent. */
  problem: MemberProblem | null;
}

/** The network did not answer while a sign-in's member proof was checked (the app's record, or whether the proof's
 *  key speaks for its account): nothing is refused for good, and the page may try again in a moment. Answer it with
 *  503, not as a failure of the server. */
export class ChatMemberUnchecked extends Error {
  constructor(reason: string, cause?: unknown) {
    super(`the member proof could not be checked now: ${reason}`, cause === undefined ? undefined : { cause });
    this.name = "ChatMemberUnchecked";
  }
}

/** What a proof's check came to: whom it shows — or nobody, and why —, and the access it was held to where the app's
 *  record was read for it. */
export interface JudgedMember {
  member: SignInMember;
  access: GrainAccess | null;
}

/**
 * `proof` held to what an app's server holds a member's proof to (24-app-studio §2a), in the order of its cost: for
 * this app and key and alive, with nothing asked; its signature, with nothing read of an account; the app's `record`
 * — a public app counts its team alone, a private one every member —; and only then whether the proof's key speaks
 * for its account now, asked of the network. Throws what the view and `record` throw: a network that did not answer
 * leaves a proof unchecked, never refused.
 */
export async function judgeMember(
  view: AppView, asked: ProofAsked, proof: SignedMemberProof | null, record: () => Promise<RegisteredGrain | null>,
): Promise<JudgedMember> {
  const none = (problem: MemberProblem | null, access: GrainAccess | null = null): JudgedMember =>
    ({ member: { account: null, roles: 0, rights: "none", problem }, access });
  if (proof === null) return none(null);
  const p = proof.proof;
  if (p.slug !== asked.slug || p.grain_key !== asked.key) return none("mismatch");
  if (!memberProofTimely(p.expires_at, asked.now)) return none("expired");
  if (!(await view.holds(proof, asked))) return none("signature");
  const g = await record();
  if (!g) return none("not_team");
  const access = accessOf(g);
  const roles = rolesOf(access, p.account);
  if (access.public ? !onTeam(access, p.account) : roles === 0) return none(access.public ? "not_team" : "not_member", access);
  if (!(await view.speaks(proof, asked))) return none("signer", access);
  return { member: { account: p.account, roles, rights: rightsOf(access, p.account), problem: null }, access };
}

export interface MembersOptions {
  /** The app's name on its network. */
  slug: string;
  /** The network the app is on, as its server reads it: the Salarium chain (`NamedView`), or a registry's. */
  view: AppView;
  now?: () => number;
  /** Events by their names, with reasons and rights alone: never an account or a key. */
  log?: (level: "info" | "warn", event: string, meta: Record<string, unknown>) => void;
}

/**
 * An app's members as its page's sign-ins read them, with no chat started: what `SignIns` takes as `members` where
 * the app's program serves a page for its team alone (`new SignIns({ …, members: (proof, key) => members.member(proof,
 * key) })`). A server with a chat asks its `ChatServer.member`, which is this check over the chat's own record.
 */
export class Members {
  private genesis: string | null = null;

  constructor(private readonly o: MembersOptions) {}

  /**
   * Who `proof` shows is behind the grain key `key` (hex): the account, its roles and its rights where it checks for
   * someone the app counts, `none` with the reason otherwise, and for no proof at all. Throws `ChatMemberUnchecked`
   * where the network did not answer.
   */
  async member(proof: SignedMemberProof | null, key: string): Promise<SignInMember> {
    if (!/^[0-9a-f]{64}$/.test(key)) throw new TypeError("key: a grain key, 64 lowercase hex digits");
    const log = this.o.log ?? (() => {});
    let judged: JudgedMember;
    try {
      this.genesis ??= (await this.o.view.nodeStatus()).genesis;
      const asked = { genesis: this.genesis, slug: this.o.slug, key, now: (this.o.now ?? Date.now)() };
      judged = await judgeMember(this.o.view, asked, proof, () => this.o.view.grain(this.o.slug));
    } catch (e) {
      // In words that name no relay by its address: the reason goes to the journal and to the page.
      const reason = chainFailure(e);
      log("warn", "signin_member_unchecked", { reason });
      throw new ChatMemberUnchecked(reason, e);
    }
    const { member } = judged;
    if (member.problem) log("info", "signin_member_refused", { reason: member.problem });
    else if (member.account !== null) log("info", "signin_member", { rights: member.rights });
    return member;
  }
}
