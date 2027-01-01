import Link from "next/link";
import { CurtainPeak, LayeredHero, RegistrationTicket } from "@/components/scroll-experience";
import { DEMO_EVENT, DEMO_SECTIONS, buildDemoSeatMap } from "@/lib/demo-data";
import { API_BASE, formatMoney, type EventItem } from "@/lib/types";

const HERO_PHOTO =
  "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Energetic_guitarist_performs_on_stage_during_a_lively_music_festival_at_night%2C_surrounded_by_vibrant_lights_and_excited_fans.jpg/1280px-Energetic_guitarist_performs_on_stage_during_a_lively_music_festival_at_night%2C_surrounded_by_vibrant_lights_and_excited_fans.jpg";

const CROWD_PHOTO =
  "https://upload.wikimedia.org/wikipedia/commons/thumb/8/85/Beach-Please-2022-crowd-stage-lights-night-performance.jpg/1280px-Beach-Please-2022-crowd-stage-lights-night-performance.jpg";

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
      <header className="sticky top-0 z-30 bg-[var(--color-ink)] text-[var(--color-paper)]">
        <div className="op-container flex h-16 items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 op-display text-lg tracking-tight text-[var(--color-paper)]">
            <img src="/logo-mark-dark.png" alt="SeatRush" width={34} height={34} className="h-8 w-8 object-contain" />
            <span>SeatRush</span>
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

      {/* Act 1: Layered Parallax Hero */}
      <LayeredHero
        photoSrc={HERO_PHOTO}
        photoAlt="Guitarist playing on stage under warm festival lights at night"
      >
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
      </LayeredHero>

      {/* Act 2: Signature Two-Pass Ticket Registration */}
      <section className="py-16 sm:py-24">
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

            <RegistrationTicket
              main={
                <div className="flex flex-col justify-between p-6 sm:p-9">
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
              }
              stub={
                <div className="op-pass-1 flex h-full flex-row items-center justify-between border-t-4 border-[var(--color-ink)] px-5 py-4 sm:flex-col sm:border-l-[6px] sm:border-t-0 sm:py-8">
                  <span className="op-display text-lg tracking-wide text-[var(--color-ink)] sm:[writing-mode:vertical-rl] sm:rotate-180 sm:text-2xl">
                    Admit one
                  </span>
                  <span className="op-label text-xs font-semibold text-[var(--color-ink)]">
                    Feb 14
                  </span>
                </div>
              }
            />
          </div>
        </div>
      </section>

      {/* Act 3: Peak Curtain Wipe */}
      <CurtainPeak
        photoSrc={CROWD_PHOTO}
        photoAlt="Festival stage light beams over a large crowd at night"
      >
        <div className="max-w-2xl">
          <h2 className="op-display text-3xl text-[var(--color-paper)] sm:text-5xl lg:text-6xl">
            One seat. One winner.
          </h2>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-[var(--color-paper)]/85">
            Redis can restart mid-sale and workers can die mid-flight. Atomic PostgreSQL updates,
            transactional outbox events, and payment reconciliation keep every ticket unique.
          </p>
          <div className="mt-7">
            <Link href={`/events/${primary.id}`} className="op-btn op-btn-primary">
              Test the seat map
            </Link>
          </div>
        </div>
      </CurtainPeak>

      {/* Act 4: Ruled Pricing Table */}
      <section className="bg-[var(--color-paper-2)] py-16 sm:py-20">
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

      {/* Footer with Required Photo Attributions */}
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
            </a>
            ,{" "}
            <a
              href="https://commons.wikimedia.org/wiki/File:Beach-Please-2022-crowd-stage-lights-night-performance.jpg"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[var(--color-paper)]"
            >
              PinkBeachPlanet
            </a>{" "}
            (Wikimedia Commons)
          </div>
        </div>
      </footer>
    </div>
  );
}
