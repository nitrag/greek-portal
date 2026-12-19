import Link from "next/link";
import { notFound } from "next/navigation";
import { LastUpdated } from "@/components/last-updated";
import { LastVisited } from "@/components/last-visited";
import { Avatar } from "@/components/avatar";
import { formatDate } from "@/lib/format";
import { requireOfficer } from "@/server/authz";
import { getMemberWithEmails } from "@/server/members";
import { removeEmail, removeMemberPhoto } from "./actions";
import { AddEmailForm, EditForm } from "./edit-form";

// Saving an address change geocodes it in the background (after()).
export const maxDuration = 60;

export default async function EditMemberPage({ params }: PageProps<"/admin/members/[id]">) {
  await requireOfficer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getMemberWithEmails(id);
  if (!data) notFound();
  const { member: a, emails, updatedBy } = data;
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/members" className="text-sm text-brand-primary hover:underline">
          ← All members
        </Link>
        <h2 className="mt-1 text-xl font-semibold">
          {a.firstName} {a.lastName}
        </h2>
        <p className="text-sm text-gray-500">
          Last visited: <LastVisited at={a.lastSeenAt} />
          {a.memberEditedAt && <> · member edited profile {formatDate(a.memberEditedAt)}</>}
          {" · "}
          <LastUpdated at={a.updatedAt} by={updatedBy} />
          {" · "}
          <Link href={`/members/${a.id}`} className="text-brand-primary hover:underline">
            View member page
          </Link>
        </p>
      </div>
      <section className="card flex items-center gap-4">
        <Avatar
          memberId={a.id}
          name={`${a.firstName} ${a.lastName}`}
          photoVersion={a.photoKey && a.photoUpdatedAt ? a.photoUpdatedAt.getTime() : null}
          size="md"
        />
        <div className="flex-1">
          <h2 className="font-semibold">Profile photo</h2>
          <p className="text-sm text-gray-500">{a.photoKey ? "Members upload their own photo. Remove it if it is inappropriate." : "No photo."}</p>
        </div>
        {a.photoKey && (
          <form action={removeMemberPhoto}>
            <input type="hidden" name="id" value={a.id} />
            <button className="btn-ghost">Remove photo</button>
          </form>
        )}
      </section>
      <EditForm
        id={a.id}
        v={{
          salutation: a.salutation, firstName: a.firstName, middleName: a.middleName, lastName: a.lastName,
          preferredName: a.preferredName, joinedOn: a.joinedOn, graduatedOn: a.graduatedOn, birthdate: a.birthdate,
          street: a.street, city: a.city, state: a.state, postalCode: a.postalCode, country: a.country,
          phone: a.phone, workPhone: a.workPhone, mobile: a.mobile, status: a.status, role: a.role, title: a.title,
        }}
      />
      <section className="card space-y-3">
        <h2 className="font-semibold">Emails</h2>
        <ul className="divide-y divide-gray-100 text-sm">
          {emails.map((e) => (
            <li key={e.id} className="flex items-center justify-between py-2">
              <span>
                {e.email} <span className="badge">{e.kind}</span>
                {e.isPrimary && <span className="badge ml-1">primary</span>}
              </span>
              <form action={removeEmail}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="emailId" value={e.id} />
                <button className="text-xs text-danger hover:underline">Remove</button>
              </form>
            </li>
          ))}
          {emails.length === 0 && <li className="py-2 text-gray-500">No emails.</li>}
        </ul>
        <AddEmailForm id={a.id} />
      </section>
    </div>
  );
}
