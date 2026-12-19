import Link from "next/link";
import {
  addDays,
  addMonths,
  appTz,
  dayHeading,
  dayKey,
  eventDayKeys,
  eventTimeLabel,
  monthGrid,
  monthLabel,
  monthOf,
  MONTH_RE,
  zonedToUtc,
  type CalendarEvent,
} from "@/lib/calendar";
import { zoneAbbr } from "@/lib/format";
import { isOfficer, requireMember } from "@/server/authz";
import { listEventsInRange, listUpcomingEvents } from "@/server/events";
import { requireFeature } from "@/server/features";
import { SubscribePanel } from "./subscribe-panel";

export const metadata = { title: "Calendar" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function chipClass(e: CalendarEvent) {
  if (e.cancelledAt) return "bg-gray-100 text-gray-500 line-through hover:bg-gray-200";
  if (e.visibility === "officers") return "bg-brand-accent/10 text-brand-accent-dark hover:bg-brand-accent/20";
  return "bg-brand-primary-soft text-brand-primary hover:bg-brand-primary/20";
}

function Chip({ e, tz }: { e: CalendarEvent; tz: string }) {
  // On narrow screens a chip is just a colored bar (the title stays available to screen readers and to the agenda view).
  return (
    <Link href={`/calendar/${e.id}`} title={e.title} className={`block h-2 truncate rounded text-xs font-medium sm:h-auto sm:px-1.5 sm:py-0.5 ${chipClass(e)}`}>
      <span className="sr-only sm:not-sr-only">
        {!e.allDay && <span className="mr-1 font-normal opacity-75">{eventTimeLabel(e, tz).replace(" ", "").toLowerCase()}</span>}
        {e.title}
      </span>
    </Link>
  );
}

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const m = await requireMember();
  await requireFeature("calendar");
  const sp = await searchParams;
  const tz = appTz();
  const caller = { memberId: m.member.id, isOfficer: isOfficer(m) };
  const now = new Date();
  const today = dayKey(now, tz);
  const viewParam = first(sp.view);
  const view = viewParam === "agenda" ? "agenda" : viewParam === "month" ? "month" : null;
  const mParam = first(sp.m);
  const monthGiven = !!mParam && MONTH_RE.test(mParam);
  const ym = monthGiven ? mParam! : monthOf(today);
  const weeks = monthGrid(ym);

  const href = (o: { m?: string | null; view?: string | null }) => {
    const q = new URLSearchParams();
    const v = o.view === undefined ? view : o.view;
    if (v) q.set("view", v);
    if (o.m) q.set("m", o.m);
    const s = q.toString();
    return s ? `/calendar?${s}` : "/calendar";
  };

  // What the agenda and the grid need. The grid always shows `ym`; the agenda is "upcoming" unless a month was chosen.
  const gridFrom = zonedToUtc(weeks[0][0], "00:00", tz);
  const gridTo = zonedToUtc(addDays(weeks[weeks.length - 1][6], 1), "00:00", tz);
  const agendaUpcoming = !monthGiven;
  const [gridEvents, agendaEvents] = await Promise.all([
    view === "agenda" ? Promise.resolve([] as CalendarEvent[]) : listEventsInRange(caller, gridFrom, gridTo),
    agendaUpcoming
      ? listUpcomingEvents(caller, zonedToUtc(today, "00:00", tz), zonedToUtc(addDays(today, 365), "00:00", tz))
      : listEventsInRange(caller, zonedToUtc(`${ym}-01`, "00:00", tz), zonedToUtc(`${addMonths(ym, 1)}-01`, "00:00", tz)),
  ]);

  const byDay = new Map<string, CalendarEvent[]>();
  for (const e of gridEvents) for (const k of eventDayKeys(e, tz)) byDay.set(k, [...(byDay.get(k) ?? []), e]);

  const agendaDays = new Map<string, CalendarEvent[]>();
  for (const e of agendaEvents) {
    for (const k of eventDayKeys(e, tz)) {
      if (agendaUpcoming ? k < today : monthOf(k) !== ym) continue;
      agendaDays.set(k, [...(agendaDays.get(k) ?? []), e]);
    }
  }

  const showMonth = view !== "agenda";
  const showAgenda = view !== "month";
  const seg = "px-3 py-2 text-sm";
  const on = "bg-brand-primary-soft font-medium text-brand-primary";
  const off = "text-gray-700 hover:bg-gray-50";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Calendar</h1>
        <nav aria-label="Calendar view" className="inline-flex overflow-hidden rounded-md border border-gray-300 bg-white">
          <Link href={href({ view: "month" })} aria-current={view === "month" ? "true" : undefined} className={`${seg} ${view === "month" ? on : view === null ? `${off} md:bg-brand-primary-soft md:font-medium md:text-brand-primary` : off}`}>
            Month
          </Link>
          <Link href={href({ view: "agenda" })} aria-current={view === "agenda" ? "true" : undefined} className={`${seg} ${view === "agenda" ? on : view === null ? `${on} md:bg-white md:font-normal md:text-gray-700` : off}`}>
            Agenda
          </Link>
        </nav>
        <SubscribePanel />
        {caller.isOfficer && (
          <Link href="/calendar/new" className="btn-primary">
            New event
          </Link>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Link href={href({ m: addMonths(ym, -1) })} aria-label="Previous month" className="btn-ghost px-3">
          ‹
        </Link>
        <Link href={href({ m: addMonths(ym, 1) })} aria-label="Next month" className="btn-ghost px-3">
          ›
        </Link>
        <Link href={href({ m: null })} className="btn-ghost">
          Today
        </Link>
        <h2 className="ml-2 text-lg font-semibold" data-testid="calendar-month">
          {monthLabel(ym)}
        </h2>
        <span className="ml-auto text-xs text-gray-500" data-testid="calendar-zone">Times in {zoneAbbr(now, tz)}</span>
      </div>

      {showMonth && (
        <div className={`card overflow-hidden p-0 ${view === null ? "hidden md:block" : ""}`} data-testid="month-grid">
          <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50 text-center text-xs font-medium text-gray-600">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          {weeks.map((w) => (
            <div key={w[0]} className="grid grid-cols-7 border-b border-gray-100 last:border-b-0">
              {w.map((k) => {
                const list = byDay.get(k) ?? [];
                const inMonth = monthOf(k) === ym;
                return (
                  <div key={k} className={`min-h-16 min-w-0 space-y-0.5 border-r border-gray-100 p-1 last:border-r-0 sm:min-h-24 ${inMonth ? "bg-white" : "bg-gray-50/70"}`}>
                    <div className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${k === today ? "bg-brand-primary font-semibold text-white" : inMonth ? "text-gray-800" : "text-gray-400"}`}>{Number(k.slice(8))}</div>
                    {list.slice(0, 3).map((e) => (
                      <Chip key={e.id} e={e} tz={tz} />
                    ))}
                    {list.length > 3 && (
                      <Link href={href({ view: "agenda", m: ym })} className="block px-1 text-xs text-gray-500 hover:underline">
                        +{list.length - 3} more
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {showAgenda && (
        <div className={`space-y-4 ${view === null ? "md:hidden" : ""}`} data-testid="agenda">
          <p className="text-sm text-gray-600">{agendaUpcoming ? "Upcoming events" : `Events in ${monthLabel(ym)}`}</p>
          {agendaDays.size === 0 ? (
            <div className="card py-10 text-center">
              <p className="font-medium">{agendaUpcoming ? "No upcoming events" : "No events this month"}</p>
              {caller.isOfficer && <p className="mt-1 text-sm text-gray-600">Use “New event” to add the first one.</p>}
            </div>
          ) : (
            [...agendaDays].map(([k, list]) => (
              <section key={k} aria-label={dayHeading(k)}>
                <h3 className={`mb-1.5 text-sm font-semibold ${k === today ? "text-brand-primary" : "text-gray-800"}`}>
                  {dayHeading(k)}
                  {k === today && <span className="ml-2 text-xs font-normal">Today</span>}
                </h3>
                <ul className="card divide-y divide-gray-100 p-0">
                  {list.map((e) => (
                    <li key={e.id}>
                      <Link href={`/calendar/${e.id}`} className="flex gap-3 px-4 py-3 hover:bg-gray-50">
                        <span className="w-24 shrink-0 text-sm text-gray-600">{eventTimeLabel(e, tz, true)}</span>
                        <span className="min-w-0 flex-1">
                          <span className={`block font-medium ${e.cancelledAt ? "text-gray-500 line-through" : ""}`}>{e.title}</span>
                          {e.locationText && <span className="block truncate text-sm text-gray-600">{e.locationText}</span>}
                        </span>
                        {e.cancelledAt && <span className="badge h-fit">Cancelled</span>}
                        {e.visibility === "officers" && <span className="badge h-fit bg-brand-accent/10 text-brand-accent-dark">Officers</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
