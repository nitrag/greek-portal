import { isOfficer, requireMember } from "@/server/authz";
import type { Caller } from "./visibility";

/** Require a signed-in member and return the discussion caller identity. */
export async function requireCaller(): Promise<Caller & { name: string }> {
  const m = await requireMember();
  return {
    memberId: m.member.id,
    isOfficer: isOfficer(m),
    name: `${m.member.preferredName || m.member.firstName} ${m.member.lastName}`,
  };
}
