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
    // Fall back to interactive sandbox preview when Go API isn't running locally.
  }
  return { events: [DEMO_EVENT], live: false };
}

export default async function HomePage() {
  const { events, live } = await loadEvents();
  const sample = buildDemoSeatMap();
  const availableCount = sample.seats.filter((s) => s.status === "available").length;

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#24242B] pb-6">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#22C55E] font-mono text-sm font-bold text-[#09090B]">
            SR
          </span>
          <span className="text-lg font-semibold tracking-tight">SeatRush</span>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-xs ${
              live
                ? "border-[#22C55E]/40 bg-[#22C55E]/10 text-[#4ADE80]"
                : "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FBBF24]"
            }`}
          >
            {live ? "Live Go API" : "Interactive Sandbox"}
          </span>
        </div>
        <nav className="flex items-center gap-5 text-sm text-[#8E8E98]">
          <Link href={`/events/${events[0].id}/queue`} className="transition hover:text-white">
            Waiting Room
          </Link>
          <Link href={`/events/${events[0].id}`} className="transition hover:text-white">
            Seat Map
          </Link>
          <a
            href="https://github.com/ThanhNguyxnOrg/SeatRush"
            target="_blank"
            rel="noreferrer"
            className="transition hover:text-white"
          >
            GitHub
          </a>
        </nav>
      </header>

      <section className="grid gap-10 py-12 lg:grid-cols-[1.25fr_0.75fr] lg:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#4ADE80]">
            Distributed Event Ticketing Engine
          </p>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
            Survive the flash sale without selling the same seat twice.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#A1A1AA]">
            PostgreSQL owns every seat invariant with conditional atomic updates and a partial unique
            index. Redis runs the fair FIFO waiting room, and NATS JetStream handles outbox relay,
            hold expiration, and dropped-callback reconciliation.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={`/events/${events[0].id}/queue`}
              className="rounded-lg bg-[#22C55E] px-5 py-3 text-sm font-semibold text-[#09090B] transition hover:bg-[#4ADE80]"
            >
              Enter Waiting Room
            </Link>
            <Link
              href={`/events/${events[0].id}`}
              className="rounded-lg border border-[#2A2A33] bg-[#111114] px-5 py-3 text-sm font-medium text-[#F4F4F5] transition hover:border-[#3F3F4C]"
            >
              Open Seat Map Directly
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {[
            { value: "0", label: "Oversold seats", sub: "Partial unique index" },
            { value: "1", label: "Winner per seat", sub: "200-way race test" },
            { value: "10k+", label: "Target VUs", sub: "k6 benchmark goal" },
            { value: "99.9%", label: "Availability SLO", sub: "Target under chaos" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[#24242B] bg-[#111114] p-4"
            >
              <div className="font-mono text-2xl font-semibold tracking-tight text-white">
                {stat.value}
              </div>
              <div className="mt-1 text-sm font-medium text-[#D4D4D8]">{stat.label}</div>
              <div className="mt-0.5 text-xs text-[#71717A]">{stat.sub}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <h2 className="text-xl font-semibold tracking-tight">On Sale Now</h2>
          <span className="font-mono text-xs text-[#8E8E98]">
            {availableCount} demo seats open
          </span>
        </div>

        <div className="grid gap-4">
          {events.map((ev) => (
            <article
              key={ev.id}
              className="flex flex-col justify-between gap-6 rounded-2xl border border-[#24242B] bg-[#111114] p-6 sm:flex-row sm:items-center"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#22C55E]/15 px-2.5 py-0.5 font-mono text-xs text-[#4ADE80]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                    ON SALE
                  </span>
                  <span className="font-mono text-xs text-[#8E8E98]">{ev.venue_name}</span>
                </div>
                <h3 className="text-2xl font-semibold tracking-tight">{ev.name}</h3>
                <div className="flex flex-wrap gap-3 pt-1 text-xs text-[#A1A1AA]">
                  {DEMO_SECTIONS.map((sec) => (
                    <span
                      key={sec.id}
                      className="rounded-md border border-[#24242B] bg-[#17171C] px-2.5 py-1 font-mono"
                    >
                      {sec.name}: {formatMoney(sec.price_cents, sec.currency)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2.5">
                <Link
                  href={`/events/${ev.id}/queue`}
                  className="rounded-lg bg-[#F4F4F5] px-4 py-2.5 text-sm font-semibold text-[#09090B] transition hover:bg-white"
                >
                  Join Queue
                </Link>
                <Link
                  href={`/events/${ev.id}`}
                  className="rounded-lg border border-[#2E2E37] px-4 py-2.5 text-sm font-medium text-[#E4E4E7] transition hover:bg-[#1A1A20]"
                >
                  View Seats
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className="mt-14 grid gap-4 border-t border-[#24242B] pt-8 text-sm text-[#8E8E98] sm:grid-cols-3">
        <div>
          <p className="font-medium text-[#E4E4E7]">Authoritative Inventory</p>
          <p className="mt-1 text-xs leading-relaxed">
            Redis outages degrade throughput, never correctness. Conditional SQL updates decide ownership.
          </p>
        </div>
        <div>
          <p className="font-medium text-[#E4E4E7]">Admission Protection</p>
          <p className="mt-1 text-xs leading-relaxed">
            Short-lived HMAC Admission Tokens bind queue graduates to their user and event IDs.
          </p>
        </div>
        <div>
          <p className="font-medium text-[#E4E4E7]">Self-Healing Checkout</p>
          <p className="mt-1 text-xs leading-relaxed">
            Outbox relay, expiration reaper, and payment reconciliation recover from crashes and lost callbacks.
          </p>
        </div>
      </footer>
    </main>
  );
}
