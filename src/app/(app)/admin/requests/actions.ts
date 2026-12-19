"use server";

import { revalidatePath } from "next/cache";
import { requireOfficer } from "@/server/authz";
import { approveRequest, denyRequest } from "@/server/requests";
import type { ActionResult } from "@/server/members";

export async function approveLink(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const m = await requireOfficer();
  const r = await approveRequest(m.member.id, String(fd.get("requestId")), {
    mode: "link",
    memberId: String(fd.get("memberId")),
  });
  revalidatePath("/admin/requests");
  return r;
}

export async function approveCreate(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const m = await requireOfficer();
  const r = await approveRequest(m.member.id, String(fd.get("requestId")), {
    mode: "create",
    firstName: String(fd.get("firstName") ?? ""),
    lastName: String(fd.get("lastName") ?? ""),
  });
  revalidatePath("/admin/requests");
  return r;
}

export async function deny(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const m = await requireOfficer();
  const r = await denyRequest(m.member.id, String(fd.get("requestId")));
  revalidatePath("/admin/requests");
  return r;
}
