import { formatDateTime, timeAgo } from "@/lib/format";

/** Relative "last visited" time with the full timestamp as a tooltip; "Never" when the member hasn't signed in. */
export function LastVisited({ at }: { at: Date | null }) {
  if (!at) return <span title="Hasn't signed in yet">Never</span>;
  return (
    <time dateTime={at.toISOString()} title={formatDateTime(at)}>
      {timeAgo(at)}
    </time>
  );
}
