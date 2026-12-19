import { createHash } from "node:crypto";

type AddressParts = { street?: string | null; city?: string | null; state?: string | null; postalCode?: string | null };

const norm = (s?: string | null) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** sha256 of normalized street|city|state|zip. */
export function addressHash(a: AddressParts): string {
  return createHash("sha256")
    .update([a.street, a.city, a.state, a.postalCode].map(norm).join("|"))
    .digest("hex");
}
