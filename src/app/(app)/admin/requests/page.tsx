import Link from "next/link";
import { listPendingRequests, listRecentApprovals, searchMembersForLink } from "@/server/requests";
import { formatDateTime, labelForStatus } from "@/lib/format";
import { memberDisplayName } from "@/server/members";
import { requireOfficer } from "@/server/authz";
import { CreateForm, DenyForm, LinkForm } from "./request-actions";

export const metadata = { title: "Access requests" };

export default async function RequestsPage({ searchParams }: PageProps<"/admin/requests">) {
  await requireOfficer();
  const sp = await searchParams;
  const reqId = typeof sp.req === "string" ? sp.req : "";
  const q = typeof sp.q === "string" ? sp.q : "";
  const [requests, recent] = await Promise.all([listPendingRequests(), listRecentApprovals()]);
  const results = reqId && q ? await searchMembersForLink(q) : [];

  return (
    <div className="space-y-4">
      {!requests.length && <p className="card text-gray-600">No pending access requests.</p>}
      {requests.map((r) => {
        const parts = r.name.split(/\s+/);
        const first = parts.length > 1 ? parts.slice(0, -1).join(" ") : parts[0];
        const last = parts.length > 1 ? parts[parts.length - 1] : "";
        const active = r.id === reqId;
        return (
          <div key={r.id} className="card space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{r.name}</p>
                <p className="text-sm text-gray-600">{r.email}</p>
                <p className="text-xs text-gray-500">Requested {formatDateTime(r.createdAt)}</p>
              </div>
              <DenyForm requestId={r.id} />
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium">Link to an existing member record</h3>
              <form className="flex gap-2">
                <input type="hidden" name="req" value={r.id} />
                <input name="q" defaultValue={active ? q : ""} placeholder="Search by name or email" className="input max-w-xs" />
                <button className="btn-ghost">Search</button>
              </form>
              {active && (
                <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                  {results.length === 0 && <li className="p-3 text-sm text-gray-500">No matches.</li>}
                  {results.map((a) => (
                    <li key={a.id} className="space-y-1 p-3">
                      <LinkForm
                        requestId={r.id}
                        memberId={a.id}
                        label={`${memberDisplayName(a)}${a.preferredName?.trim() && a.preferredName.trim() !== a.firstName ? ` (${a.firstName})` : ""}${a.joinedOn ? ` ('${a.joinedOn.slice(2, 4)})` : ""}${
                          a.userId ? " · already linked" : ""
                        }`}
                      />
                      <p className="text-xs text-gray-500">{a.emails.join(", ") || "no emails"} · {labelForStatus(a.status)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2 border-t border-gray-100 pt-3">
              <h3 className="text-sm font-medium">Or create a new member record</h3>
              <CreateForm requestId={r.id} firstName={first} lastName={last} />
            </div>
          </div>
        );
      })}

      {recent.length > 0 && (
        <section className="card space-y-2">
          <h2 className="text-sm font-medium">Recently approved</h2>
          <ul className="divide-y divide-gray-100">
            {recent.map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
                <div className="min-w-0">
                  {d.memberId ? (
                    <Link href={`/admin/members/${d.memberId}`} className="font-medium text-brand-primary hover:underline">
                      {d.memberName}
                    </Link>
                  ) : (
                    <span className="font-medium">{d.name}</span>
                  )}{" "}
                  <span className="text-gray-600">{d.email}</span>
                </div>
                <p className="text-xs text-gray-500">
                  {d.decidedAt && formatDateTime(d.decidedAt)}
                  {d.deciderName && ` by ${d.deciderName}`}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
