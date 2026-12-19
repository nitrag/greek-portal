"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/server/authz";
import { requireFeature } from "@/server/features";
import { dismissMapNotice } from "@/server/members";

export async function dismissMapNoticeAction() {
  const m = await requireMember();
  await requireFeature("map");
  await dismissMapNotice(m.member.id);
  revalidatePath("/map");
}
