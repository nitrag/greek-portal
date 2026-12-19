import Link from "next/link";
import { labelForRole, labelForStatus, timeAgo, formatDateTime } from "@/lib/format";
import { listMembers, MEMBER_SORTS, type MemberSort } from "@/server/members";
import { LastVisited } from "@/components/last-visited";
import { requireOfficer } from "@/server/authz";

export const metadata = { title: "Members" };

export default async function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  await requireOfficer();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const sortParam = typeof sp.sort === "string" ? sp.sort : "";
  const sort: MemberSort = (MEMBER_SORTS as readonly string[]).includes(sortParam) ? (sortParam as MemberSort) : "name";
  const rows = await listMembers(q, 200, sort);
  return (
    <div className="space-y-4">
      <form className="flex gap-2">
        <input name="q" defaultValue={q} placeholder="Search name or email" className="input max-w-sm" />
        <select name="sort" defaultValue={sort} aria-label="Sort by" className="input w-auto">
          <option value="name">Sort: Name</option>
          <option value="last_visited">Sort: Last visited</option>
          <option value="last_updated">Sort: Last updated</option>
        </select>
        <button className="btn-primary">Search</button>
      </form>
      <p className="text-sm text-gray-500">
        {rows.length} result{rows.length === 1 ? "" : "s"}
        {rows.length === 200 && " (showing first 200; refine your search)"}
      </p>
      <div className="card overflow-x-auto !p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="hidden px-3 py-2 sm:table-cell">Class year</th>
              <th className="px-3 py-2">Emails</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Role</th>
              <th className="hidden px-3 py-2 sm:table-cell">Last visited</th>
              <th className="hidden px-3 py-2 md:table-cell">Last updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((a) => (
              <tr key={a.id} className="hover:bg-gray-50">
                <td className="px-3 py-2">
                  <Link href={`/admin/members/${a.id}`} className="font-medium text-brand-primary hover:underline">
                    {a.lastName}, {a.firstName}
                  </Link>
                </td>
                <td className="hidden px-3 py-2 sm:table-cell">{a.joinedOn?.slice(0, 4) ?? ""}</td>
                <td className="px-3 py-2 text-gray-600 [overflow-wrap:anywhere]">{a.emails.join(", ")}</td>
                <td className="px-3 py-2">{labelForStatus(a.status)}</td>
                <td className="px-3 py-2">
                  {labelForRole(a.role)}
                  {a.title && <span className="block text-xs text-gray-500">{a.title}</span>}
                </td>
                <td className="hidden px-3 py-2 text-gray-600 sm:table-cell" data-testid="last-visited">
                  <LastVisited at={a.lastSeenAt} />
                </td>
                <td className="hidden px-3 py-2 text-gray-600 md:table-cell">
                  <time dateTime={a.updatedAt.toISOString()} title={formatDateTime(a.updatedAt)}>
                    {timeAgo(a.updatedAt)}
                  </time>
                  <span className="block text-xs text-gray-500">by {a.updatedBy ? (a.updatedByName ?? "Unknown member") : "System import"}</span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-gray-500">
                  No members found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
