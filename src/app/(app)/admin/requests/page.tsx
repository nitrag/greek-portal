import { listPendingRequests, searchMembersForLink } from "@/server/requests";
import { formatDateTime, labelForStatus } from "@/lib/format";
import { requireOfficer } from "@/server/authz";
import { CreateForm, DenyForm, LinkForm } from "./request-actions";

export const metadata = { title: "Access requests" };

export default async function RequestsPage({ searchParams }: PageProps<"/admin/requests">) {
  await requireOfficer();
  const sp = await searchParams;
  const reqId = typeof sp.req === "string" ? sp.req : "";
  const q = typeof sp.q === "string" ? sp.q : "";
  const requests = await listPendingRequests();
  const results = reqId && q ? await searchMembersForLink(q) : [];

  if (!requests.length) {
    return <p className="card text-gray-600">No pending access requests.</p>;
  }

  return (
    <div className="space-y-4">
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
                        label={`${a.firstName} ${a.lastName}${a.joinedOn ? ` ('${a.joinedOn.slice(2, 4)})` : ""}${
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
    </div>
  );
}
