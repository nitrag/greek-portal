import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { appTz } from "@/lib/calendar";
import type { ThreadListItem } from "@/server/discussion";
import { ThreadBadges } from "./thread-badges";

export function ThreadRow({ t, showChannel }: { t: ThreadListItem; showChannel?: boolean }) {
  return (
    <li>
      <Link href={`/t/${t.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-gray-50">
        <span
          className={`mt-2 h-2 w-2 shrink-0 rounded-full ${t.unread ? "bg-brand-accent" : "bg-transparent"}`}
          title={t.unread ? "Unread" : undefined}
          aria-label={t.unread ? "Unread" : undefined}
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`${t.unread ? "font-semibold" : "font-medium"} text-gray-900`}>{t.title}</span>
            <ThreadBadges t={t} />
          </span>
          <span className="mt-0.5 block text-xs text-gray-500">
            {showChannel && <>{t.channelName} · </>}
            {t.authorName} · <LocalTime at={t.lastActivityAt} mode="relative" clubTz={appTz()} />
          </span>
        </span>
        <span className="shrink-0 text-xs text-gray-500">
          {t.replyCount} {t.replyCount === 1 ? "reply" : "replies"}
        </span>
      </Link>
    </li>
  );
}
