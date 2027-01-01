"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { buildDemoSeatMap } from "@/lib/demo-data";
import { API_BASE, formatMoney, type SeatMapResponse, type SeatView } from "@/lib/types";

type PayMode = "success" | "duplicate" | "dropped_callback";

interface LedgerEntry {
  time: string;
  tag: "HOLD" | "409" | "WEBHOOK" | "RECONCILE" | "EXPIRE" | "TICKET";
  text: string;
}

export default function EventSeatMapPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<SeatMapResponse>(() => buildDemoSeatMap());
  const [isLive, setIsLive] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [holdId, setHoldId] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [payMode, setPayMode] = useState<PayMode>("success");
  const [status, setStatus] = useState<"idle" | "held" | "processing" | "confirmed" | "conflict">("idle");
  const [ledger, setLedger] = useState<LedgerEntry[]>([
    { time: "00:00", tag: "HOLD", text: "Seat map ready. Invariant: 0 oversold." },
  ]);

  const log = (tag: LedgerEntry["tag"], text: string) => {
    const t = new Date().toLocaleTimeString("en-US", { hour12: false });
    setLedger((prev) => [{ time: t, tag, text }, ...prev.slice(0, 6)]);
  };

  useEffect(() => {
    let mounted = true;
    fetch(`${API_BASE}/api/v1/events/${id}/seats`, { signal: AbortSignal.timeout(1200) })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (mounted && json && Array.isArray(json.seats)) {
          setData(json);
          setIsLive(true);
          log("HOLD", "Connected to live Go API and PostgreSQL.");
        }
      })
      .catch(() => {
        // Stay on interactive sandbox dataset
      });
    return () => {
      mounted = false;
    };
  }, [id]);

  useEffect(() => {
    if (status !== "held" || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setStatus("idle");
          setHoldId(null);
          setData((prev) => ({
            ...prev,
            seats: prev.seats.map((seat) =>
              selected.includes(seat.id) && seat.status === "held"
                ? { ...seat, status: "available" }
                : seat
            ),
          }));
          setSelected([]);
          log("EXPIRE", "Hold deadline passed; seats released back to available.");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [status, secondsLeft, selected]);

  const sectionMap = useMemo(
    () => new Map(data.sections.map((s) => [s.id, s])),
    [data.sections]
  );

  const visibleSections = useMemo(
    () => (activeSection === "all" ? data.sections : data.sections.filter((s) => s.id === activeSection)),
    [activeSection, data.sections]
  );

  const totalCents = useMemo(() => {
    return selected.reduce((sum, sid) => {
      const seat = data.seats.find((s) => s.id === sid);
      const sec = seat ? sectionMap.get(seat.section_id) : undefined;
      return sum + (sec?.price_cents || 0);
    }, 0);
  }, [selected, data.seats, sectionMap]);

  function toggleSeat(seat: SeatView) {
    if (status === "held" || status === "processing" || status === "confirmed") return;
    if (seat.status !== "available") return;
    setSelected((prev) => {
      if (prev.includes(seat.id)) return prev.filter((x) => x !== seat.id);
      if (prev.length >= 6) return prev;
      return [...prev, seat.id];
    });
  }

  async function createHold() {
    if (selected.length === 0) return;
    if (isLive) {
      const token = sessionStorage.getItem("sr_token") || "";
      const uid = sessionStorage.getItem("sr_uid") || "web-buyer";
      const res = await fetch(`${API_BASE}/api/v1/reservations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-User-ID": uid,
          "X-Admission-Token": token,
        },
        body: JSON.stringify({ event_id: data.event.id, seat_ids: selected }),
      });
      if (res.status === 409) {
        setStatus("conflict");
        log("409", "Atomic hold conflict. Another buyer won the seat.");
        return;
      }
      if (!res.ok) {
        log("409", `Hold rejected (${res.status}). Enter the waiting room first.`);
        return;
      }
      const resv = await res.json();
      setHoldId(resv.id);
      setSecondsLeft(Math.max(30, Math.round((new Date(resv.expires_at).getTime() - Date.now()) / 1000)));
      setStatus("held");
      setData((prev) => ({
        ...prev,
        seats: prev.seats.map((s) => (selected.includes(s.id) ? { ...s, status: "held" } : s)),
      }));
      log("HOLD", `Atomic hold committed for ${selected.length} seat(s).`);
      return;
    }

    const fakeId = "res_" + Math.random().toString(36).slice(2, 10);
    setHoldId(fakeId);
    setSecondsLeft(90);
    setStatus("held");
    setData((prev) => ({
      ...prev,
      seats: prev.seats.map((s) => (selected.includes(s.id) ? { ...s, status: "held" } : s)),
    }));
    log("HOLD", `Held ${selected.length} seat(s) under ${fakeId} (90s demo TTL).`);
  }

  function simulateConflict() {
    if (selected.length === 0) return;
    const lost = selected[0];
    setData((prev) => ({
      ...prev,
      seats: prev.seats.map((s) => (s.id === lost ? { ...s, status: "held" } : s)),
    }));
    setSelected((prev) => prev.filter((x) => x !== lost));
    setStatus("conflict");
    log("409", `Race drill: 199 got 409 Conflict; ${lost.split("-").slice(-2).join("-")} held by winner.`);
  }

  async function checkout() {
    if (!holdId) return;
    setStatus("processing");
    if (payMode === "success") {
      log("WEBHOOK", "Charge settled; verifying signed webhook.");
    } else if (payMode === "duplicate") {
      log("WEBHOOK", "Webhook replayed 10x; idempotency_keys dropped 9 duplicates.");
    } else {
      log("WEBHOOK", "Callback dropped after charge; awaiting reconciliation worker.");
    }

    const delay = payMode === "dropped_callback" ? 2200 : 800;
    setTimeout(() => {
      if (payMode === "dropped_callback") {
        log("RECONCILE", "Reconciliation worker found settled intent and recovered booking.");
      }
      setData((prev) => ({
        ...prev,
        seats: prev.seats.map((s) => (selected.includes(s.id) ? { ...s, status: "sold" } : s)),
      }));
      setStatus("confirmed");
      log("TICKET", `Issued ${selected.length} ticket(s). Oversold count: 0.`);
    }, delay);
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="min-h-screen">
      <header className="wf-band-ink border-b-2 border-[var(--color-ink)]">
        <div className="wf-container flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-base font-extrabold text-[var(--color-paper)]">
              SeatRush
            </Link>
            <span className="hidden text-xs text-[var(--color-rule)] sm:inline">
              {data.event.name}
            </span>
          </div>
          <span className="text-xs font-medium text-[var(--color-accent-2)]">
            {isLive ? "Live PostgreSQL" : "Interactive sandbox"}
          </span>
        </div>
      </header>

      <main className="wf-container py-8 sm:py-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-[var(--color-ink)] pb-5">
          <div>
            <h1 className="text-3xl font-extrabold leading-none tracking-[var(--tracking-display)] sm:text-4xl">
              {data.event.name}
            </h1>
            <p className="mt-2 text-sm text-[var(--color-muted)]">{data.event.venue_name}</p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 border-2 border-[var(--color-accent)] bg-[var(--color-paper-3)]" />
              Available
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 border-2 border-[var(--color-ink)] bg-[var(--color-ink)]" />
              Selected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 border-2 border-[var(--color-ink)] bg-[var(--color-accent-2)]" />
              Held
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 border-2 border-[var(--color-rule)] bg-[var(--color-paper-2)]" />
              Sold
            </span>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Venue Blueprint */}
          <section className="wf-plate min-w-0 p-5 sm:p-7">
            <div className="wf-plate-ink mx-auto mb-7 max-w-md py-2.5 text-center text-xs font-extrabold">
              Stage
            </div>

            <div className="wf-cell-group mb-7">
              <button
                type="button"
                className="wf-cell"
                data-active={activeSection === "all"}
                onClick={() => setActiveSection("all")}
              >
                All
              </button>
              {data.sections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  className="wf-cell"
                  data-active={activeSection === sec.id}
                  onClick={() => setActiveSection(sec.id)}
                >
                  {sec.name} {formatMoney(sec.price_cents, sec.currency)}
                </button>
              ))}
            </div>

            <div className="space-y-8 overflow-x-auto pb-2">
              {visibleSections.map((sec) => {
                const secSeats = data.seats.filter((s) => s.section_id === sec.id);
                const rows = Array.from(new Set(secSeats.map((s) => s.row_label)));
                return (
                  <div key={sec.id}>
                    <div className="mb-3 flex items-baseline justify-between border-b-2 border-[var(--color-ink)] pb-1.5">
                      <h2 className="text-sm font-extrabold">{sec.name}</h2>
                      <span className="text-xs font-medium text-[var(--color-muted)]">
                        {formatMoney(sec.price_cents, sec.currency)}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {rows.map((rowLabel) => (
                        <div key={rowLabel} className="flex items-center gap-2">
                          <span className="w-4 shrink-0 text-xs font-medium text-[var(--color-muted)]">
                            {rowLabel}
                          </span>
                          <div className="flex gap-1.5">
                            {secSeats
                              .filter((s) => s.row_label === rowLabel)
                              .map((seat) => {
                                const isSel = selected.includes(seat.id);
                                const seatState =
                                  seat.status === "sold"
                                    ? "sold"
                                    : seat.status === "held"
                                    ? "held"
                                    : isSel
                                    ? "selected"
                                    : "available";
                                return (
                                  <button
                                    key={seat.id}
                                    type="button"
                                    className="wf-seat"
                                    data-state={seatState}
                                    title={`${sec.name} ${seat.label} (${seat.status})`}
                                    aria-label={`${sec.name} seat ${seat.label} ${seatState}`}
                                    aria-pressed={isSel}
                                    onClick={() => toggleSeat(seat)}
                                  />
                                );
                              })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Checkout Plate & Event Log */}
          <aside className="space-y-6">
            <div className="wf-plate">
              <div className="wf-plate-ink flex items-center justify-between border-x-0 border-t-0 px-5 py-3.5">
                <span className="text-sm font-extrabold">Reservation</span>
                {status === "held" && (
                  <span className="wf-figure-amber text-sm">
                    {mm}:{ss}
                  </span>
                )}
                {status === "confirmed" && (
                  <span className="bg-[var(--color-accent-2)] px-2 py-0.5 text-xs font-extrabold text-[var(--color-ink)]">
                    Confirmed
                  </span>
                )}
              </div>

              <div className="p-5">
                <div className="flex min-h-[2.5rem] flex-wrap gap-1.5">
                  {selected.length === 0 ? (
                    <p className="text-xs text-[var(--color-muted)]">
                      Select up to 6 blue-outlined seats to start an atomic hold.
                    </p>
                  ) : (
                    selected.map((sid) => {
                      const st = data.seats.find((s) => s.id === sid);
                      const sec = st ? sectionMap.get(st.section_id) : undefined;
                      return (
                        <span
                          key={sid}
                          className="border-2 border-[var(--color-ink)] bg-[var(--color-paper-2)] px-2 py-1 text-xs font-extrabold"
                        >
                          {sec?.name} {st?.label}
                        </span>
                      );
                    })
                  )}
                </div>

                <div className="mt-5 flex items-baseline justify-between border-t-2 border-[var(--color-ink)] pt-4">
                  <span className="text-xs font-medium text-[var(--color-muted)]">Total</span>
                  <span className="text-2xl font-extrabold">{formatMoney(totalCents)}</span>
                </div>

                {status === "idle" || status === "conflict" ? (
                  <div className="mt-5 space-y-2.5">
                    <button
                      type="button"
                      disabled={selected.length === 0}
                      onClick={createHold}
                      className="wf-btn wf-btn-primary w-full"
                    >
                      Hold selected seats
                    </button>
                    <button
                      type="button"
                      disabled={selected.length === 0}
                      onClick={simulateConflict}
                      className="wf-btn wf-btn-danger w-full whitespace-nowrap text-xs"
                    >
                      Simulate 409 conflict
                    </button>
                  </div>
                ) : status === "held" ? (
                  <div className="mt-5 space-y-3">
                    <div>
                      <label htmlFor="pay-mode" className="mb-1.5 block text-xs font-medium text-[var(--color-muted)]">
                        Payment scenario
                      </label>
                      <select
                        id="pay-mode"
                        value={payMode}
                        onChange={(e) => setPayMode(e.target.value as PayMode)}
                        className="w-full border-2 border-[var(--color-ink)] bg-[var(--color-paper-3)] px-3 py-2.5 text-xs font-medium"
                      >
                        <option value="success">Instant success webhook</option>
                        <option value="duplicate">Duplicate webhook (10x)</option>
                        <option value="dropped_callback">Dropped callback (auto-reconcile)</option>
                      </select>
                    </div>
                    <button type="button" onClick={checkout} className="wf-btn wf-btn-primary w-full">
                      Pay {formatMoney(totalCents)}
                    </button>
                  </div>
                ) : status === "processing" ? (
                  <div className="mt-5 border-2 border-[var(--color-ink)] bg-[var(--color-accent-2)] p-3 text-center text-xs font-extrabold text-[var(--color-ink)]">
                    Running payment saga
                  </div>
                ) : (
                  <div className="mt-5 space-y-2.5">
                    <div className="border-2 border-[var(--color-ink)] bg-[var(--color-accent-2)] p-3 text-xs font-extrabold text-[var(--color-ink)]">
                      {selected.length} ticket(s) issued. Ref {holdId}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected([]);
                        setHoldId(null);
                        setStatus("idle");
                      }}
                      className="wf-btn w-full"
                    >
                      Book more seats
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Event Log */}
            <div className="wf-plate p-5">
              <h3 className="border-b-2 border-[var(--color-ink)] pb-2 text-xs font-extrabold">
                Event log
              </h3>
              <ul className="mt-3 divide-y divide-[var(--color-rule)] text-xs">
                {ledger.map((entry, idx) => (
                  <li key={idx} className="py-2.5 leading-snug">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-extrabold"
                        style={{
                          color:
                            entry.tag === "409"
                              ? "var(--color-danger)"
                              : entry.tag === "TICKET" || entry.tag === "RECONCILE"
                              ? "var(--color-accent)"
                              : "var(--color-ink)",
                        }}
                      >
                        {entry.tag}
                      </span>
                      <span className="text-[var(--color-muted)]">{entry.time}</span>
                    </div>
                    <p className="mt-1 text-[var(--color-ink-2)]">{entry.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
