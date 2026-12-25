// A name of the network looked for and bought with nobody told which before it is its buyer's (Saltix 55-issuers §5.6).
//
// Whoever hears of a free name can buy it before the person who asked: the node that is asked whether it is free, and
// whoever reads a purchase on its way to a block. So a name of eight characters or more is looked for here among the
// marks of every name that is **not** free, which a node lists without being asked about one; and where the network
// sells it for a commitment — from protocol version 16 —, its price is paid for a hash of the name, its buyer and a
// secret, and the name said only once that payment is old enough that nobody can be before it.
//
// The rules are the chain's own, held by its client: which names have a mark, what a commitment is, when it is ripe.
import { randomBytes } from "node:crypto";
import type { Hex, NamePurchaseView } from "@salarium/client";
import { toHex } from "./bytes.js";
import type { Reached } from "./chain.js";

/** A name that is anyone's to buy, as it was learned with no node told which: its price in wei, the contract it is paid to,
 *  and the height the chain said both at. */
export interface FreeName {
  price: string;
  issuer: Hex;
  height: number;
}

/** A name being bought for a commitment: what takes it once its price was paid. **Kept before the price is sent and until
 *  the name is taken**: without the secret nobody can take the name, and the price stays with the network's contract. It
 *  opens nothing but this purchase, and only for its buyer; it is no key. */
export interface NamePurchase {
  name: string;
  /** The account that pays and will hold the name, in the network's written form. */
  buyer: string;
  issuer: Hex;
  secret: Hex;
}

/** The buyer a read of how names are sold names: nobody. */
const NOBODY = `0x${"0".repeat(40)}`;

const drawn = (bytes: number): Hex => `0x${toHex(randomBytes(bytes))}`;

/** A purchase of `name` begun, with a secret of its own. */
export const purchaseOf = (name: string, buyer: string, free: Pick<FreeName, "issuer">): NamePurchase => ({ name, buyer, issuer: free.issuer, secret: drawn(32) });

/** A name of the longest form drawn at random, one nobody holds: what is asked of the network of a name still to be
 *  bought — an app's price, the same under each — is asked under it. */
export const unsaidName = (): string => String.fromCharCode(...Array.from(randomBytes(32), (byte) => 97 + (byte % 26)));

/**
 * `name` where it is anyone's to buy, no node told which name was asked (55-issuers §5.6, A1 to A5): null where it is to
 * be asked by its name — another's or one's own already, sold by auction or never sold, or a network that does not sell
 * names for a commitment. The marks are asked of another relay than the one that reads, which is then asked by the name
 * where they call it taken: a node that marked a free name would learn so who looks for it. Where the others give none,
 * the one that reads gives them. Throws where no relay gave any: nobody is asked by the name in their place.
 */
export async function freeName(reached: Reached, name: string): Promise<FreeName | null> {
  // At home first: one sold by auction, or never sold, has no mark. A client that holds no marks says that of any other.
  const why = reached.light.namesFree([name]).names[0]!.why;
  if (why !== null && why !== "no_marks" && why !== "held") return null;
  // How names are sold now, asked with a secret of no purchase: the node is asked for a word that is nobody's.
  const read = await reached.run((chain) => chain.records([{ name_purchase: { name: unsaidName(), buyer: NOBODY, secret: drawn(32) } }]));
  const sells = (read.records[0]?.record ?? null) as NamePurchaseView | null;
  if (sells === null || !sells.commits || sells.issuer === null) return null;
  const marked = (by: Reached) => by.run((chain) => chain.namesFree([name]));
  const others = reached.others();
  const said = others === reached ? await marked(reached) : await marked(others).catch(() => marked(reached));
  return said.names[0]!.free === true ? { price: sells.price, issuer: sells.issuer, height: read.height } : null;
}

/** Where `purchase` stands, its name told to nobody: whether it was paid for, and whether its name may be taken now. Null
 *  where nothing stands paid for it — not yet, or no more: its name taken, or its price given back. */
export async function purchaseStands(reached: Reached, purchase: NamePurchase): Promise<NamePurchaseView["made"] & { clock: string } | null> {
  const { name, buyer, secret } = purchase;
  const read = await reached.run((chain) => chain.records([{ name_purchase: { name, buyer, secret } }]));
  const stands = (read.records[0]?.record ?? null) as NamePurchaseView | null;
  return stands?.made ? { ...stands.made, clock: stands.clock } : null;
}
