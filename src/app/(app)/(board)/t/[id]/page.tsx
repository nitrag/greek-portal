import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { BoardShell } from "@/components/discussion/board-shell";
import { PostForm } from "@/components/discussion/composer";
import { Markdown } from "@/components/discussion/markdown";
import { AttachmentList } from "@/components/discussion/attachments";
import { DeleteThreadControl, EditablePost, HideControl, ReplyButton } from "@/components/discussion/post-client";
import { ThreadBadges } from "@/components/discussion/thread-badges";
import { LocalTime } from "@/components/local-time";
import { appTz } from "@/lib/calendar";
import { getThread, getThreadSubscription, markRead, REACTION_EMOJI, requireCaller, type ThreadSubscriptionView, type ThreadView } from "@/server/discussion";
import { moderateAction, reactAction, replyAction, threadSubscriptionAction } from "../../actions";

type Post = ThreadView["posts"][number];

export async function generateMetadata({ params }: PageProps<"/t/[id]">) {
  void params;
  return { title: "Thread" };
}

function Op({ op, threadId, postId, label }: { op: string; threadId: string; postId?: string; label: string }) {
  return (
    <form action={moderateAction} className="flex items-center gap-1">
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="threadId" value={threadId} />
      {postId && <input type="hidden" name="postId" value={postId} />}
      <button className="rounded px-2 py-1 text-left text-xs hover:bg-gray-100">{label}</button>
    </form>
  );
}

function Reactions({ post, threadId, readOnly }: { post: Post; threadId: string; readOnly: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {REACTION_EMOJI.map((emoji) => {
        const r = post.reactions.find((x) => x.emoji === emoji);
        return (
          <form key={emoji} action={reactAction}>
            <input type="hidden" name="postId" value={post.id} />
            <input type="hidden" name="threadId" value={threadId} />
            <input type="hidden" name="emoji" value={emoji} />
            <button
              disabled={readOnly}
              aria-pressed={r?.mine ?? false}
              className={`rounded-full border px-2 py-0.5 text-xs ${
                r?.mine ? "border-brand-primary bg-brand-primary-soft" : r ? "border-gray-300 bg-white" : "border-transparent text-gray-400 hover:border-gray-300"
              }`}
            >
              {emoji}
              {r ? ` ${r.n}` : ""}
            </button>
          </form>
        );
      })}
    </div>
  );
}

function PostCard({
  post,
  threadId,
  caller,
  locked,
  readOnly,
  isNew,
  title,
  nested,
  children,
}: {
  post: Post;
  threadId: string;
  caller: { memberId: string; isOfficer: boolean };
  locked: boolean;
  readOnly: boolean;
  isNew: boolean;
  title?: string;
  nested?: boolean;
  children?: React.ReactNode;
}) {
  if (post.removed || post.body === null) {
    return (
      <div id={`post-${post.id}`} className={`${nested ? "ml-4 border-l-2 border-gray-200 pl-3 sm:ml-8" : ""} scroll-mt-24`}>
        <article className="card">
          <p className="text-sm italic text-gray-500">This message has been removed by an Officer.</p>
        </article>
        {children}
      </div>
    );
  }
  const body = post.body;
  const canEdit = !readOnly && (post.authorId === caller.memberId || caller.isOfficer) && (!locked || caller.isOfficer);
  const canReply = !readOnly && !post.isOpening && (!locked || caller.isOfficer);
  return (
    <div id={`post-${post.id}`} className={`${nested ? "ml-4 border-l-2 border-gray-200 pl-3 sm:ml-8" : ""} scroll-mt-24`}>
      <article className={`card ${post.hidden ? "border-danger/40 bg-red-50/40" : ""}`}>
        <header className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <Avatar memberId={post.authorId} name={post.authorName} photoVersion={post.authorPhotoVersion} size="sm" />
          <Link href={`/members/${post.authorId}`} className="font-medium hover:text-brand-primary hover:underline">
            {post.authorName}
          </Link>
          {post.authorIsOfficer && <span className="badge !bg-brand-primary-soft !text-brand-primary">{post.authorTitle || "Officer"}</span>}
          <LocalTime at={post.createdAt} clubTz={appTz()} className="text-xs text-gray-500" />
          {isNew && <span className="badge !bg-brand-accent !text-white">New</span>}
        </header>
        {post.hidden && (
          <p className="mb-2 rounded bg-danger/10 px-2 py-1 text-xs text-danger">
            Hidden{post.hiddenReason ? `: ${post.hiddenReason}` : ""}. Only officers can see this.
          </p>
        )}
        <EditablePost postId={post.id} threadId={threadId} initialBody={body} title={title} canEdit={canEdit} attachments={post.attachments}>
          <Markdown>{body}</Markdown>
          <AttachmentList attachments={post.attachments} />
        </EditablePost>
        {post.editedAt && <p className="mt-2 text-xs text-gray-500">edited</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Reactions post={post} threadId={threadId} readOnly={readOnly} />
          {canReply && <ReplyButton threadId={threadId} parentPostId={post.id} />}
          {caller.isOfficer && !post.isOpening && (
            post.hidden ? (
              <Op op="unhide-post" threadId={threadId} postId={post.id} label="Unhide" />
            ) : (
              <HideControl op="hide-post" threadId={threadId} postId={post.id} />
            )
          )}
        </div>
      </article>
      {children}
    </div>
  );
}

const REASON: Record<string, string> = {
  author: "You're subscribed because you started this thread.",
  replied: "You're subscribed because you replied.",
  mentioned: "You're subscribed because you were mentioned.",
  manual: "You're subscribed.",
  all: "You're following every thread (notifications set to All).",
};

/** Subscribe / Unsubscribe, with why. From an email's unsubscribe link (`?unsubscribe=1`) it asks to confirm. */
function SubscriptionControl({ threadId, sub, confirm, done }: { threadId: string; sub: ThreadSubscriptionView; confirm: boolean; done: boolean }) {
  if (done && !sub.subscribed) {
    return (
      <p className="mb-3 rounded bg-gray-100 px-3 py-2 text-sm text-gray-700" role="status">
        You&apos;ve unsubscribed from this thread. You&apos;ll still be notified if someone @mentions you.
      </p>
    );
  }
  if (confirm && sub.subscribed) {
    return (
      <form action={threadSubscriptionAction} className="mb-3 flex flex-wrap items-center gap-3 rounded border border-gray-200 bg-white px-3 py-2 text-sm">
        <input type="hidden" name="threadId" value={threadId} />
        <input type="hidden" name="subscribe" value="0" />
        <input type="hidden" name="from" value="email" />
        <span className="flex-1">Stop notifications about new replies in this thread?</span>
        <button className="btn-primary">Unsubscribe</button>
      </form>
    );
  }
  return (
    <form action={threadSubscriptionAction} className="flex items-center gap-2 text-xs text-gray-600">
      <input type="hidden" name="threadId" value={threadId} />
      <input type="hidden" name="subscribe" value={sub.subscribed ? "0" : "1"} />
      <span>{sub.subscribed ? REASON[sub.reason ?? "manual"] : "You're not getting notifications about new replies."}</span>
      <button className="btn-ghost !px-2 !py-1 text-xs">{sub.subscribed ? "Unsubscribe" : "Subscribe"}</button>
    </form>
  );
}

export default async function ThreadPage({ params, searchParams }: PageProps<"/t/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const caller = await requireCaller();
  const view = await getThread(caller, id);
  if (!view) notFound();
  const { thread, channel } = view;
  await markRead(caller, thread.id);
  const sub = await getThreadSubscription(caller, thread.id);

  const opening = view.posts.find((p) => p.isOpening);
  const replies = view.posts.filter((p) => !p.isOpening);
  const ids = new Set(replies.map((p) => p.id));
  const top = replies.filter((p) => !p.parentPostId || !ids.has(p.parentPostId));
  const kids = (id: string) => replies.filter((p) => p.parentPostId === id);
  const isNew = (p: Post) => p.authorId !== caller.memberId && (!view.lastReadAt || p.createdAt > view.lastReadAt);
  // an archived channel is read-only for everyone, officers included
  const readOnly = channel.archived;
  const common = { threadId: thread.id, caller, locked: thread.locked, readOnly };

  return (
    <BoardShell caller={caller} activeSlug={channel.slug}>
      <p className="mb-2 text-sm">
        <Link href={`/c/${channel.slug}`} className="text-brand-primary hover:underline">
          ← {channel.name}
        </Link>
      </p>
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold">{thread.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <span>
              Started by{" "}
              <Link href={`/members/${thread.authorId}`} className="hover:text-brand-primary hover:underline">
                {view.authorName}
              </Link>
            </span>
            <ThreadBadges t={thread} />
          </div>
        </div>
        {caller.isOfficer && (
          <details className="relative">
            <summary className="btn-ghost cursor-pointer list-none">Moderate</summary>
            <div className="absolute right-0 z-20 mt-1 w-56 space-y-0.5 rounded-md border border-gray-200 bg-white p-2 shadow-lg">
              <Op op={thread.pinned ? "unpin" : "pin"} threadId={thread.id} label={thread.pinned ? "Unpin" : "Pin"} />
              <Op op={thread.locked ? "unlock" : "lock"} threadId={thread.id} label={thread.locked ? "Unlock replies" : "Lock replies"} />
              {thread.hidden ? (
                <Op op="unhide-thread" threadId={thread.id} label="Unhide thread" />
              ) : (
                <HideControl op="hide-thread" threadId={thread.id} label="Hide thread" />
              )}
              <div className="my-1 border-t border-gray-100" />
              <DeleteThreadControl
                threadId={thread.id}
                title={thread.title}
                replyCount={replies.length}
                attachmentCount={view.posts.reduce((n, p) => n + p.attachments.length, 0)}
              />
            </div>
          </details>
        )}
      </div>
      <div className="mb-3">
        <SubscriptionControl threadId={thread.id} sub={sub} confirm={sp.unsubscribe === "1"} done={sp.unsubscribed === "1"} />
      </div>
      {thread.hidden && (
        <p className="mb-3 rounded bg-danger/10 px-3 py-2 text-sm text-danger">
          This thread is hidden{thread.hiddenReason ? `: ${thread.hiddenReason}` : ""}. Only officers and the author can see it.
        </p>
      )}
      {channel.archived ? (
        <p className="mb-3 rounded bg-gray-100 px-3 py-2 text-sm text-gray-700">
          {channel.name} is archived. Its threads are read-only and only officers can see them.
        </p>
      ) : (
        thread.locked && <p className="mb-3 rounded bg-gray-100 px-3 py-2 text-sm text-gray-700">This thread is locked. No new replies.</p>
      )}

      <div className="space-y-3">
        {opening && (
          <PostCard post={opening} {...common} isNew={false} title={thread.title} />
        )}
        {top.map((p) => (
          <PostCard key={p.id} post={p} {...common} isNew={isNew(p)}>
            <div className="mt-3 space-y-3">
              {kids(p.id).map((k) => (
                <PostCard key={k.id} post={k} {...common} isNew={isNew(k)} nested />
              ))}
            </div>
          </PostCard>
        ))}
      </div>

      {!readOnly && (!thread.locked || caller.isOfficer) ? (
        <div className="card mt-6">
          <h2 className="mb-2 font-medium">Reply</h2>
          <PostForm action={replyAction} hidden={{ threadId: thread.id }} submitLabel="Post reply" rows={4} resetOnSuccess />
        </div>
      ) : null}
    </BoardShell>
  );
}
