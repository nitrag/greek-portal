import Link from "next/link";
import { formatDateTime } from "@/lib/format";

export type UpdatedBy = { id: string; name: string } | null;

/** "Last updated <date/time> by <name>". `by` null = "System import"; viewerId marks "you". */
export function LastUpdated({ at, by, viewerId, className }: { at: Date; by: UpdatedBy; viewerId?: string; className?: string }) {
  return (
    <span className={className} data-testid="last-updated">
      Last updated <time dateTime={at.toISOString()}>{formatDateTime(at)}</time> by{" "}
      {!by ? (
        "System import"
      ) : by.id === viewerId ? (
        "you"
      ) : (
        <Link href={`/members/${by.id}`} className="text-brand-primary hover:underline">
          {by.name}
        </Link>
      )}
    </span>
  );
}
