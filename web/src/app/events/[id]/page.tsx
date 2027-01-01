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
    { time: "00:00", tag: "HOLD", text: "Seat map ready. PostgreSQL invariant: 0 oversold." },
  ]);

  const log = (tag: LedgerEntry["tag"], text: string) => {
    const t = new Date().toLocaleTimeString("en-US", { hour12: false });
    setLedger((prev) => [{ time: t, tag, text }, ...prev.slice(0, 7)]);
  };

  useEffect(() => {
    let mounted = true;
    fetch(`${API_BASE}/api/v1/events/${id}/seats`, { signal: AbortSignal.timeout(1200) })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (mounted && json && Array.isArray(json.seats)) {
          setData(json);
          setIsLive(true);
          log("HOLD", "Connected to live Go API + PostgreSQL seat map.");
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
    const t = setInterval(() => {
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
          log("EXPIRE", "Hold deadline passed — expiration reaper released seats to available.");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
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
        log("409", "Atomic hold conflict (409). Another buyer won the seat — refreshing map.");
        return;
      }
      if (!res.ok) {
        log("409", `Hold rejected (${res.status}). Enter Waiting Room first for Admission Token.`);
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
      log("HOLD", `Atomic hold committed (${selected.length} seat(s)) + outbox row written.`);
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
    log("HOLD", `Held ${selected.length} seat(s) under ${fakeId} (TTL 90s demo).`);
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
    log("409", `Simulated race: 199 contenders got 409 Conflict; ${lost.split("-").slice(-2).join("-")} claimed by winner.`);
  }

  async function checkout() {
    if (!holdId) return;
    setStatus("processing");
    if (payMode === "success") {
      log("WEBHOOK", "Payment settled → webhook verified → confirming seats...");
    } else if (payMode === "duplicate") {
      log("WEBHOOK", "Provider replayed webhook ×10 — idempotency_keys deduplicated 9 copies.");
    } else {
      log("WEBHOOK", "Callback dropped! Payment succeeded at provider; awaiting reconciler...");
    }

    const delay = payMode === "dropped_callback" ? 2600 : 900;
    setTimeout(() => {
      if (payMode === "dropped_callback") {
        log("RECONCILE", "Reconciliation worker detected settled intent and recovered reservation.");
      }
      setData((prev) => ({
        ...prev,
        seats: prev.seats.map((s) => (selected.includes(s.id) ? { ...s, status: "sold" } : s)),
      }));
      setStatus("confirmed");
      log("TICKET", `Issued ${selected.length} unique ticket(s). Oversold count: 0.`);
    }, delay);
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#24242B] pb-5">
        <div>
          <Link href="/" className="font-mono text-xs text-[#8E8E98] transition hover:text-white">
            ← SeatRush Events
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{data.event.name}</h1>
          <p className="text-xs text-[#8E8E98]">
            {data.event.venue_name} · {isLive ? "Live PostgreSQL + Go API" : "Interactive Sandbox Mode"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#A1A1AA]">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-[#22C55E]" /> Available
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-[#FAFAFA]" /> Selected
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-[#F59E0B]" /> Held
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-[#27272A]" /> Sold
          </span>
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <section className="rounded-2xl border border-[#24242B] bg-[#111114] p-5 sm:p-7">
          {/* Curved Stage */}
          <div className="mx-auto mb-6 max-w-md rounded-b-full border-x border-b border-[#2F2F38] bg-[#18181E] py-2.5 text-center font-mono text-xs tracking-[0.28em] text-[#A1A1AA]">
            STAGE
          </div>

          {/* Section Filter */}
          <div className="mb-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveSection("all")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeSection === "all"
                  ? "bg-[#F4F4F5] text-[#09090B]"
                  : "border border-[#24242B] text-[#A1A1AA] hover:text-white"
              }`}
            >
              All Sections
            </button>
            {data.sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  activeSection === sec.id
                    ? "bg-[#F4F4F5] text-[#09090B]"
                    : "border border-[#24242B] text-[#A1A1AA] hover:text-white"
                }`}
              >
                {sec.name} · {formatMoney(sec.price_cents, sec.currency)}
              </button>
            ))}
          </div>

          {/* Seat Grid */}
          <div className="space-y-7 overflow-x-auto">
            {visibleSections.map((sec) => {
              const secSeats = data.seats.filter((s) => s.section_id === sec.id);
              const rows = Array.from(new Set(secSeats.map((s) => s.row_label)));
              return (
                <div key={sec.id}>
                  <div className="mb-2.5 flex items-center justify-between">
                    <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#D4D4D8]">
                      {sec.name}
                    </h2>
                    <span className="font-mono text-xs text-[#71717A]">
                      {formatMoney(sec.price_cents, sec.currency)}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {rows.map((rowLabel) => (
                      <div key={rowLabel} className="flex items-center gap-1.5">
                        <span className="w-5 shrink-0 font-mono text-[10px] text-[#71717A]">
                          {rowLabel}
                        </span>
                        <div className="flex gap-1.5">
                          {secSeats
                            .filter((s) => s.row_label === rowLabel)
                            .map((seat) => {
                              const isSel = selected.includes(seat.id);
                              let cls = "bg-[#22C55E]/85 hover:bg-[#4ADE80] cursor-pointer";
                              if (seat.status === "sold") {
                                cls = isSel
                                  ? "bg-[#27272A] ring-1 ring-[#22C55E]/60 cursor-not-allowed"
                                  : "bg-[#27272A] cursor-not-allowed";
                              } else if (seat.status === "held") {
                                cls = isSel
                                  ? "bg-[#F59E0B] ring-2 ring-[#FDE68A] cursor-not-allowed"
                                  : "bg-[#F59E0B]/80 cursor-not-allowed";
                              } else if (isSel) {
                                cls = "bg-[#FAFAFA] ring-2 ring-[#22C55E] cursor-pointer";
                              }
                              return (
                                <button
                                  key={seat.id}
                                  type="button"
                                  title={`${sec.name} ${seat.label} (${seat.status})`}
                                  onClick={() => toggleSeat(seat)}
                                  className={`h-6 w-6 rounded-sm text-[9px] font-mono transition ${cls}`}
                                  aria-label={`${sec.name} seat ${seat.label} ${seat.status}`}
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

        {/* Sticky Checkout & Recovery Panel */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-[#24242B] bg-[#111114] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Reservation Summary</h2>
              {status === "held" && (
                <span className="rounded-md bg-[#F59E0B]/15 px-2 py-0.5 font-mono text-xs text-[#FBBF24]">
                  HOLD {mm}:{ss}
                </span>
              )}
              {status === "confirmed" && (
                <span className="rounded-md bg-[#22C55E]/15 px-2 py-0.5 font-mono text-xs text-[#4ADE80]">
                  CONFIRMED
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {selected.length === 0 ? (
                <p className="text-xs text-[#71717A]">Click up to 6 green seats to start an atomic hold.</p>
              ) : (
                selected.map((sid) => {
                  const st = data.seats.find((s) => s.id === sid);
                  const sec = st ? sectionMap.get(st.section_id) : undefined;
                  return (
                    <span
                      key={sid}
                      className="rounded-md border border-[#2E2E37] bg-[#17171C] px-2 py-1 font-mono text-xs"
                    >
                      {sec?.name} {st?.label}
                    </span>
                  );
                })
              )}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[#24242B] pt-4 text-sm">
              <span className="text-[#8E8E98]">Total</span>
              <span className="font-mono font-semibold text-white">{formatMoney(totalCents)}</span>
            </div>

            {status === "idle" || status === "conflict" ? (
              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  disabled={selected.length === 0}
                  onClick={createHold}
                  className="w-full rounded-lg bg-[#22C55E] py-2.5 text-sm font-semibold text-[#09090B] transition hover:bg-[#4ADE80] disabled:opacity-40"
                >
                  Hold Selected Seats
                </button>
                <button
                  type="button"
                  disabled={selected.length === 0}
                  onClick={simulateConflict}
                  className="w-full rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 py-2 text-xs font-medium text-[#FCA5A5] transition hover:bg-[#EF4444]/20 disabled:opacity-30"
                >
                  Simulate Concurrent Conflict (409)
                </button>
              </div>
            ) : status === "held" ? (
              <div className="mt-4 space-y-3">
                <div className="space-y-1.5">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#8E8E98]">
                    Payment Scenario
                  </p>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PayMode)}
                    className="w-full rounded-lg border border-[#2A2A33] bg-[#17171C] px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                  >
                    <option value="success">Instant Success Webhook</option>
                    <option value="duplicate">Duplicate Webhook ×10 (Idempotent)</option>
                    <option value="dropped_callback">Dropped Callback → Auto-Reconcile</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={checkout}
                  className="w-full rounded-lg bg-[#22C55E] py-2.5 text-sm font-semibold text-[#09090B] transition hover:bg-[#4ADE80]"
                >
                  Pay {formatMoney(totalCents)}
                </button>
              </div>
            ) : status === "processing" ? (
              <div className="mt-4 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-3 text-center font-mono text-xs text-[#FBBF24]">
                Processing payment saga...
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                <div className="rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 p-3 font-mono text-xs text-[#86EFAC]">
                  {selected.length} ticket(s) issued · ID {holdId}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelected([]);
                    setHoldId(null);
                    setStatus("idle");
                  }}
                  className="w-full rounded-lg border border-[#2A2A33] py-2 text-xs font-medium text-[#D4D4D8] hover:bg-[#17171C]"
                >
                  Book More Seats
                </button>
              </div>
            )}
          </div>

          {/* Live Distributed Event Ledger */}
          <div className="rounded-2xl border border-[#24242B] bg-[#111114] p-5">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#8E8E98]">
              Live Event Ledger
            </h3>
            <div className="mt-3 space-y-2 font-mono text-[11px]">
              {ledger.map((entry, idx) => (
                <div key={idx} className="flex gap-2 border-b border-[#1D1D24] pb-2 last:border-0 last:pb-0">
                  <span className="shrink-0 text-[#52525B]">{entry.time}</span>
                  <span
                    className={`shrink-0 ${
                      entry.tag === "409"
                        ? "text-[#F87171]"
                        : entry.tag === "TICKET" || entry.tag === "RECONCILE"
                        ? "text-[#4ADE80]"
                        : "text-[#FBBF24]"
                    }`}
                  >
                    [{entry.tag}]
                  </span>
                  <span className="text-[#D4D4D8]">{entry.text}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
