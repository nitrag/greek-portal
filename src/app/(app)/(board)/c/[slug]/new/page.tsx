import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BoardShell } from "@/components/discussion/board-shell";
import { getChannel, requireCaller } from "@/server/discussion";
import { createThreadAction } from "../../../actions";
import { NewThreadForm } from "./new-thread-form";

export const metadata = { title: "New thread" };

export default async function NewThreadPage({ params }: PageProps<"/c/[slug]/new">) {
  const { slug } = await params;
  const caller = await requireCaller();
  const channel = await getChannel(caller, slug);
  if (!channel) notFound();
  if (channel.archived || (!caller.isOfficer && !channel.membersCanPost)) redirect(`/c/${slug}`);
  return (
    <BoardShell caller={caller} activeSlug={slug}>
      <p className="mb-2 text-sm">
        <Link href={`/c/${slug}`} className="text-brand-primary hover:underline">
          ← {channel.name}
        </Link>
      </p>
      <h1 className="mb-3 text-xl font-semibold">New thread in {channel.name}</h1>
      <div className="card">
        <NewThreadForm action={createThreadAction} channel={slug} channelOfficersOnly={channel.visibility !== "all"} isOfficer={caller.isOfficer} />
      </div>
    </BoardShell>
  );
}
