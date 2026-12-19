import Link from "next/link";
import { notFound } from "next/navigation";
import { LastUpdated } from "@/components/last-updated";
import { labelForRole, labelForStatus } from "@/lib/format";
import { LastVisited } from "@/components/last-visited";
import { Avatar } from "@/components/avatar";
import { Markdown } from "@/components/discussion/markdown";
import { SocialLinks } from "@/components/social-links";
import { isOfficer, requireMember } from "@/server/authz";
import { getMemberPage } from "@/server/members";

export const metadata = { title: "Member" };

export default async function MemberPage({ params }: PageProps<"/members/[id]">) {
  const m = await requireMember();
  const { id } = await params;
  const officer = isOfficer(m);
  const p = await getMemberPage({ isOfficer: officer }, id);
  if (!p) notFound();
  const fullName = `${p.name} ${p.lastName}`;
  const hasContact = p.email || p.phones.length > 0 || p.address;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="card flex flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left">
        <Avatar memberId={p.id} name={fullName} photoVersion={p.photoUpdatedAt} size="lg" />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <h1 className="text-2xl font-semibold">{fullName}</h1>
            <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-gray-600 sm:justify-start">
              {p.classYear && <span>Class year {p.classYear}</span>}
              {p.isOfficer && <span className="badge !bg-brand-primary-soft !text-brand-primary">{p.title || "Officer"}</span>}
              {p.role === "alumni" && <span className="badge">{labelForRole(p.role)}</span>}
              {p.status !== "active" && <span className="badge">{labelForStatus(p.status)}</span>}
            </p>
            {p.place && <p className="mt-1 text-sm text-gray-600">{p.place}</p>}
          </div>
          <div className="flex justify-center sm:justify-start">
            <SocialLinks links={p.links} />
          </div>
          {officer && p.updated && (
            <p className="text-xs text-gray-500">
              <LastUpdated at={p.updated.at} by={p.updated.by} />
            </p>
          )}
          {officer && (
            <p className="text-xs text-gray-500">
              Last visited: <LastVisited at={p.lastSeenAt} />
            </p>
          )}
          {officer && (
            <p className="text-sm">
              <Link href={`/admin/members/${p.id}`} className="text-brand-primary hover:underline">
                Edit in admin
              </Link>
            </p>
          )}
        </div>
      </div>
      {p.bio && (
        <section className="card" data-testid="member-bio">
          <h2 className="mb-2 font-semibold">About</h2>
          <Markdown>{p.bio}</Markdown>
        </section>
      )}
      {hasContact && (
        <section className="card">
          <h2 className="mb-2 font-semibold">Contact</h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[7rem_1fr]">
            {p.email && (
              <>
                <dt className="text-gray-500">Email</dt>
                <dd className="break-all">
                  <a href={`mailto:${p.email}`} className="text-brand-primary underline">
                    {p.email}
                  </a>
                </dd>
              </>
            )}
            {p.phones.map((ph) => (
              <div key={ph.label} className="contents">
                <dt className="text-gray-500">{ph.label}</dt>
                <dd>{ph.value}</dd>
              </div>
            ))}
            {p.address && (
              <>
                <dt className="text-gray-500">Address</dt>
                <dd>
                  {p.address.map((l) => (
                    <span key={l} className="block">
                      {l}
                    </span>
                  ))}
                </dd>
              </>
            )}
          </dl>
        </section>
      )}
    </div>
  );
}
