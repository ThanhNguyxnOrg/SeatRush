import Link from "next/link";
import { DEMO_EVENT, DEMO_SECTIONS, buildDemoSeatMap } from "@/lib/demo-data";
import { API_BASE, formatMoney, type EventItem } from "@/lib/types";

const HERO_PHOTO =
  "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Energetic_guitarist_performs_on_stage_during_a_lively_music_festival_at_night%2C_surrounded_by_vibrant_lights_and_excited_fans.jpg/1280px-Energetic_guitarist_performs_on_stage_during_a_lively_music_festival_at_night%2C_surrounded_by_vibrant_lights_and_excited_fans.jpg";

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
    // Fall back to interactive sandbox when Go API isn't running locally.
  }
  return { events: [DEMO_EVENT], live: false };
}

export default async function HomePage() {
  const { events, live } = await loadEvents();
  const primary = events[0];
  const sample = buildDemoSeatMap();

  const sectionCounts = DEMO_SECTIONS.map((sec) => {
    const open = sample.seats.filter((s) => s.section_id === sec.id && s.status === "available").length;
    const total = sample.seats.filter((s) => s.section_id === sec.id).length;
    return { ...sec, open, total };
  });

  return (
    <div className="min-h-screen">
      {/* Ink Nav */}
      <header className="bg-[var(--color-ink)] text-[var(--color-paper)]">
        <div className="op-container flex h-16 items-center justify-between gap-4">
          <Link href="/" className="op-display text-lg tracking-tight text-[var(--color-paper)]">
            SeatRush
          </Link>
          <nav className="flex items-center gap-6">
            <Link
              href={`/events/${primary.id}/queue`}
              className="hidden text-sm font-semibold text-[var(--color-paper)] hover:underline sm:inline"
            >
              Waiting room
            </Link>
            <Link
              href={`/events/${primary.id}`}
              className="hidden text-sm font-semibold text-[var(--color-paper)] hover:underline sm:inline"
            >
              Seat map
            </Link>
            <a
              href="https://github.com/ThanhNguyxnOrg/SeatRush"
              target="_blank"
              rel="noreferrer"
              className="hidden text-sm font-semibold text-[var(--color-paper)] hover:underline sm:inline"
            >
              GitHub
            </a>
            <Link href={`/events/${primary.id}/queue`} className="op-btn op-btn-primary">
              Tickets
            </Link>
          </nav>
        </div>
      </header>

      {/* Full-bleed Photographic Concert Hero */}
      <section className="op-photo-pass op-grain relative min-h-[540px] sm:min-h-[600px]">
        <img
          src={HERO_PHOTO}
          alt="Guitarist playing on stage under warm festival lights at night"
          width={2300}
          height={1530}
          className="absolute inset-0 h-full w-full object-cover object-[45%_35%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, oklch(17% 0.008 60 / 0.35) 0%, oklch(17% 0.008 60 / 0.78) 68%, oklch(17% 0.008 60 / 0.94) 100%)",
          }}
        />
        <div className="op-container relative z-10 flex min-h-[540px] flex-col justify-end py-14 sm:min-h-[600px] sm:py-20">
          <h1 className="op-display max-w-[16ch] text-4xl text-[var(--color-paper)] sm:text-6xl lg:text-7xl">
            Doors open. Zero oversell.
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-[var(--color-paper)]/90 sm:text-lg">
            PostgreSQL holds every seat once; Redis keeps the line fair.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={`/events/${primary.id}/queue`} className="op-btn op-btn-primary">
              Enter waiting room
            </Link>
            <Link href={`/events/${primary.id}`} className="op-btn op-btn-light">
              Open seat map
            </Link>
          </div>
        </div>
      </section>

      {/* Physical Two-Pass Concert Ticket Bill */}
      <section className="py-16 sm:py-20">
        <div className="op-container">
          <div className="mb-10 border-t-4 border-[var(--color-ink)] pt-4" />
          <div className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-center">
            <div className="min-w-0">
              <h2 className="op-display text-3xl text-[var(--color-ink)] sm:text-5xl">
                Your seat, from this page.
              </h2>
              <p className="mt-4 max-w-sm text-base leading-relaxed text-[var(--color-ink-2)]">
                {live
                  ? "Connected directly to the Go API, Redis waiting room, and PostgreSQL inventory."
                  : "Interactive sandbox preview wired to the exact reservation and recovery flow."}
              </p>
              <div className="mt-7">
                <Link href={`/events/${primary.id}/queue`} className="op-btn op-btn-secondary">
                  See the queue
                </Link>
              </div>
            </div>

            {/* Printed Two-Pass Ticket */}
            <div className="op-grain relative grid overflow-hidden sm:grid-cols-[1fr_140px]">
              <div className="op-pass-2 flex flex-col justify-between p-6 sm:p-9">
                <div className="flex items-baseline justify-between gap-4 text-xs font-semibold">
                  <span>{primary.venue_name}</span>
                  <span>{live ? "Live API" : "Demo bill"}</span>
                </div>
                <div className="my-10">
                  <div className="op-display text-3xl text-[var(--color-ink)] sm:text-5xl">
                    {primary.name}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-4 border-t-2 border-[var(--color-ink)] pt-4">
                  <div>
                    <div className="op-label text-xs text-[var(--color-ink-2)]">Oversold</div>
                    <div className="op-display mt-1 text-2xl sm:text-3xl">0</div>
                  </div>
                  <div>
                    <div className="op-label text-xs text-[var(--color-ink-2)]">Hold TTL</div>
                    <div className="op-display mt-1 text-2xl sm:text-3xl">5m</div>
                  </div>
                  <div>
                    <div className="op-label text-xs text-[var(--color-ink-2)]">From</div>
                    <div className="op-display mt-1 text-2xl sm:text-3xl">$65</div>
                  </div>
                </div>
              </div>

              <div className="op-pass-1 flex flex-row items-center justify-between border-t-4 border-[var(--color-ink)] px-5 py-4 sm:flex-col sm:border-l-[6px] sm:border-t-0 sm:py-8">
                <span className="op-display text-lg tracking-wide text-[var(--color-ink)] sm:[writing-mode:vertical-rl] sm:rotate-180 sm:text-2xl">
                  Admit one
                </span>
                <span className="op-label text-xs font-semibold text-[var(--color-ink)]">
                  Feb 14
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Ruled Pricing Table */}
      <section className="bg-[var(--color-paper-2)] py-16">
        <div className="op-container">
          <div className="border-t-4 border-[var(--color-ink)] pt-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 className="op-display text-2xl sm:text-4xl">Nightly sections</h2>
              <Link
                href={`/events/${primary.id}`}
                className="op-label text-sm underline decoration-2 underline-offset-4 hover:text-[var(--color-focus)]"
              >
                Pick exact seats
              </Link>
            </div>
            <div className="mt-8 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left">
                <thead>
                  <tr className="border-b-2 border-[var(--color-ink)] text-xs text-[var(--color-muted)]">
                    <th className="op-label py-3 pr-4">Section</th>
                    <th className="op-label py-3 pr-4">Open seats</th>
                    <th className="op-label py-3 pr-4">Unit price</th>
                    <th className="op-label py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)]">
                  {sectionCounts.map((sec, idx) => (
                    <tr key={sec.id}>
                      <td className="op-display py-5 pr-4 text-xl sm:text-2xl">{sec.name}</td>
                      <td className="py-5 pr-4 text-sm text-[var(--color-ink-2)]">
                        {sec.open} of {sec.total}
                      </td>
                      <td className="op-display py-5 pr-4 text-xl sm:text-2xl">
                        {formatMoney(sec.price_cents, sec.currency)}
                      </td>
                      <td className="py-5 text-right">
                        <span
                          className={`op-label inline-block px-3 py-1.5 text-xs ${
                            idx === 0 ? "op-pass-2" : "op-pass-1"
                          }`}
                        >
                          On sale
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Footer with Required Photo Attribution */}
      <footer className="bg-[var(--color-ink)] py-10 text-[var(--color-paper)]">
        <div className="op-container flex flex-col justify-between gap-4 text-xs text-[var(--color-paper)]/75 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-4">
            <span className="op-display text-sm text-[var(--color-paper)]">SeatRush</span>
            <span>Open-source Go ticketing engine</span>
          </div>
          <div>
            Photographs:{" "}
            <a
              href="https://commons.wikimedia.org/wiki/File:Energetic_guitarist_performs_on_stage_during_a_lively_music_festival_at_night,_surrounded_by_vibrant_lights_and_excited_fans.jpg"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[var(--color-paper)]"
            >
              Shixart1985
            </a>{" "}
            (CC BY 2.0, Wikimedia Commons)
          </div>
        </div>
      </footer>
    </div>
  );
}
