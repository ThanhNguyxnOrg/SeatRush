import Link from "next/link";
import { DEMO_EVENT, DEMO_SECTIONS, buildDemoSeatMap } from "@/lib/demo-data";
import { API_BASE, formatMoney, type EventItem } from "@/lib/types";

async function loadEvents(): Promise<{ events: EventItem[]; live: boolean }> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/events`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.events) && data.events.length > 0) {
        return { events: data.events, live: true };
      }
    }
  } catch {
    // Fall back to sandbox preview when Go API is offline.
  }
  return { events: [DEMO_EVENT], live: false };
}

export default async function HomePage() {
  const { events, live } = await loadEvents();
  const primaryEvent = events[0];
  const sample = buildDemoSeatMap();

  const sectionCounts = DEMO_SECTIONS.map((sec) => {
    const open = sample.seats.filter((s) => s.section_id === sec.id && s.status === "available").length;
    const total = sample.seats.filter((s) => s.section_id === sec.id).length;
    return { ...sec, open, total };
  });

  return (
    <div className="min-h-screen">
      {/* Ink Masthead */}
      <header className="wf-band-ink border-b-2 border-[var(--color-ink)]">
        <div className="wf-container flex h-16 items-center justify-between gap-4">
          <Link href="/" className="text-base font-extrabold tracking-tight text-[var(--color-paper)]">
            SeatRush
          </Link>
          <nav className="flex items-center gap-6 text-sm font-medium">
            <Link
              href={`/events/${primaryEvent.id}/queue`}
              className="hidden text-[var(--color-paper)] underline-offset-4 hover:underline sm:inline"
            >
              Waiting room
            </Link>
            <Link
              href={`/events/${primaryEvent.id}`}
              className="hidden text-[var(--color-paper)] underline-offset-4 hover:underline sm:inline"
            >
              Seat map
            </Link>
            <a
              href="https://github.com/ThanhNguyxnOrg/SeatRush"
              target="_blank"
              rel="noreferrer"
              className="hidden text-[var(--color-paper)] underline-offset-4 hover:underline sm:inline"
            >
              GitHub
            </a>
            <Link
              href={`/events/${primaryEvent.id}/queue`}
              className="inline-flex h-10 items-center border-2 border-[var(--color-paper)] px-4 text-xs font-extrabold text-[var(--color-paper)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]"
            >
              Enter queue
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero Stage */}
      <section className="py-12 sm:py-16 lg:py-20">
        <div className="wf-container grid gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center">
          <div className="min-w-0">
            <h1 className="max-w-[14ch] text-4xl font-extrabold leading-[0.98] tracking-[var(--tracking-display)] sm:text-6xl">
              Every seat held once.
            </h1>
            <p className="mt-6 max-w-md text-base leading-relaxed text-[var(--color-ink-2)]">
              PostgreSQL owns every seat invariant; Redis queues the crowd fairly.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={`/events/${primaryEvent.id}/queue`} className="wf-btn wf-btn-primary">
                Enter waiting room
              </Link>
              <Link href={`/events/${primaryEvent.id}`} className="wf-btn">
                Open seat map
              </Link>
            </div>
          </div>

          {/* Signature Live Departure Plate */}
          <div
            className="wf-plate"
            style={{ boxShadow: "var(--shadow-card)" }}
          >
            <div className="flex items-center justify-between border-b-2 border-[var(--color-ink)] px-5 py-3">
              <span className="text-sm font-extrabold">{primaryEvent.venue_name}</span>
              <span className="text-xs font-medium text-[var(--color-accent)]">
                {live ? "Live Go API" : "Interactive sandbox"}
              </span>
            </div>

            <div className="wf-band-ink divide-y divide-[var(--color-ink-rule)] px-5 py-1">
              {sectionCounts.map((sec) => (
                <div key={sec.id} className="flex items-baseline justify-between py-3.5 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="inline-block h-2.5 w-2.5 border border-[var(--color-paper)]"
                      style={{
                        background:
                          sec.name === "VIP"
                            ? "var(--color-accent-2)"
                            : sec.name === "Floor"
                            ? "var(--color-accent)"
                            : "var(--color-paper)",
                      }}
                    />
                    <span className="font-medium">{sec.name}</span>
                  </div>
                  <div className="flex items-baseline gap-5">
                    <span className="text-xs text-[var(--color-rule)]">{sec.open} open</span>
                    <span className="wf-figure-amber text-base">
                      {formatMoney(sec.price_cents, sec.currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-[var(--color-accent-2)] px-5 py-5 text-[var(--color-ink)]">
              <div className="text-xs font-medium">Inventory invariant</div>
              <div className="mt-1 text-2xl font-extrabold leading-tight">
                0 oversold seats
              </div>
              <div className="mt-1 text-xs font-medium">
                Atomic SQL update and partial unique index on active holds.
              </div>
            </div>

            <div className="flex items-center justify-between border-t-2 border-[var(--color-ink)] px-5 py-2.5 text-xs text-[var(--color-muted)]">
              <span className="font-medium text-[var(--color-accent)]">Sale open</span>
              <span>{primaryEvent.name}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Departure Board Ink Band */}
      <section className="wf-band-ink py-14 sm:py-16">
        <div className="wf-container">
          <div className="flex flex-col justify-between gap-4 border-b-2 border-[var(--color-paper)] pb-5 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-3xl font-extrabold leading-none tracking-[var(--tracking-display)] sm:text-4xl">
                Sale board
              </h2>
              <p className="mt-2 text-sm text-[var(--color-rule)]">
                Current section capacity, unit price, and hold policy for this event.
              </p>
            </div>
            <Link
              href={`/events/${primaryEvent.id}`}
              className="text-sm font-extrabold text-[var(--color-accent-2)] underline underline-offset-4 hover:text-[var(--color-paper)]"
            >
              Inspect live grid
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b-2 border-[var(--color-paper)] text-xs font-medium text-[var(--color-rule)]">
                  <th className="py-3 pr-4">Section</th>
                  <th className="py-3 pr-4">Available</th>
                  <th className="py-3 pr-4">Price</th>
                  <th className="py-3 pr-4">Hold window</th>
                  <th className="py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-ink-rule)]">
                {sectionCounts.map((sec) => (
                  <tr key={sec.id}>
                    <td className="py-4 pr-4 font-extrabold">{sec.name}</td>
                    <td className="py-4 pr-4 text-[var(--color-rule)]">
                      {sec.open} of {sec.total}
                    </td>
                    <td className="py-4 pr-4 text-xl wf-figure-amber">
                      {formatMoney(sec.price_cents, sec.currency)}
                    </td>
                    <td className="py-4 pr-4 text-[var(--color-rule)]">5 min TTL</td>
                    <td className="py-4 text-right">
                      <span className="inline-block bg-[var(--color-accent-2)] px-2.5 py-1 text-xs font-extrabold text-[var(--color-ink)]">
                        On sale
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Route as Three Bordered Plates */}
      <section className="py-14 sm:py-16">
        <div className="wf-container">
          <h2 className="text-2xl font-extrabold tracking-[var(--tracking-display)] sm:text-3xl">
            How a ticket clears
          </h2>
          <div className="mt-8 grid gap-0 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Join the line",
                desc: "Redis sorted sets assign strict FIFO position and issue a signed Admission Token.",
              },
              {
                step: "02",
                title: "Hold atomically",
                desc: "PostgreSQL updates sorted seat rows together; overlapping buyers receive 409 Conflict.",
              },
              {
                step: "03",
                title: "Reconcile and issue",
                desc: "Outbox relay, expiration reaper, and payment reconciliation recover from worker crashes.",
              },
            ].map((item, idx) => (
              <div
                key={item.step}
                className={`wf-plate p-6 ${idx > 0 ? "md:-ml-[2px] -mt-[2px] md:mt-0" : ""}`}
              >
                <div className="text-3xl font-extrabold text-[var(--color-accent)]">{item.step}</div>
                <h3 className="mt-4 text-lg font-extrabold">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-2)]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Minimal Footer */}
      <footer className="border-t-2 border-[var(--color-ink)] bg-[var(--color-paper-2)] py-8">
        <div className="wf-container flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--color-muted)]">
          <span className="font-extrabold text-[var(--color-ink)]">SeatRush</span>
          <span>Target goals: 0 oversold seats, 1 winner per seat, 10k+ benchmark VUs, 99.9% SLO.</span>
          <a
            href="https://github.com/ThanhNguyxnOrg/SeatRush"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-[var(--color-ink)] underline underline-offset-4 hover:text-[var(--color-accent)]"
          >
            Source on GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
