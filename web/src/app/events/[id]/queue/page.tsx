"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/types";

export default function WaitingRoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [position, setPosition] = useState(42);
  const [total, setTotal] = useState(1280);
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<"live" | "sandbox">("sandbox");

  useEffect(() => {
    let active = true;
    const uid =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("sr_uid") ||
          (() => {
            const generated = "buyer-" + Math.random().toString(36).slice(2, 8);
            window.sessionStorage.setItem("sr_uid", generated);
            return generated;
          })()
        : "guest";

    async function tryLiveQueue() {
      try {
        const res = await fetch(`${API_BASE}/api/v1/events/${id}/queue/join`, {
          method: "POST",
          headers: { "X-User-ID": uid },
          signal: AbortSignal.timeout(1000),
        });
        if (!res.ok) return false;
        const data = await res.json();
        if (!active) return true;
        setMode("live");
        setPosition(data.position || 1);
        setTotal(data.queue_length || 1);
        if (data.admission_token) {
          setToken(data.admission_token);
          sessionStorage.setItem("sr_token", data.admission_token);
        }
        return true;
      } catch {
        return false;
      }
    }

    tryLiveQueue().then((isLive) => {
      if (isLive) {
        const poll = setInterval(async () => {
          try {
            const res = await fetch(`${API_BASE}/api/v1/events/${id}/queue/status`, {
              headers: { "X-User-ID": uid },
            });
            if (!res.ok) return;
            const d = await res.json();
            if (!active) return;
            setPosition(d.position || 0);
            setTotal(d.queue_length || 0);
            if (d.status === "admitted" && d.admission_token) {
              setToken(d.admission_token);
              sessionStorage.setItem("sr_token", d.admission_token);
              clearInterval(poll);
            }
          } catch {
            // Keep polling on transient network errors
          }
        }, 1500);
        return () => clearInterval(poll);
      }

      const sim = setInterval(() => {
        setPosition((prev) => {
          const next = Math.max(0, prev - 14);
          if (next === 0) {
            const tok = "adm_sandbox_" + Math.random().toString(36).slice(2, 12);
            setToken(tok);
            if (typeof window !== "undefined") sessionStorage.setItem("sr_token", tok);
            clearInterval(sim);
          }
          return next;
        });
      }, 650);
      return () => clearInterval(sim);
    });

    return () => {
      active = false;
    };
  }, [id]);

  const admitted = Boolean(token);
  const blocks = 12;
  const filledBlocks = admitted ? blocks : Math.max(1, Math.round(((42 - position) / 42) * blocks));

  return (
    <div className="min-h-screen">
      <header className="wf-band-ink border-b-2 border-[var(--color-ink)]">
        <div className="wf-container flex h-16 items-center justify-between">
          <Link href="/" className="text-base font-extrabold text-[var(--color-paper)]">
            SeatRush
          </Link>
          <span className="text-xs font-medium text-[var(--color-rule)]">
            {mode === "live" ? "Redis FIFO queue" : "Sandbox FIFO simulation"}
          </span>
        </div>
      </header>

      <main className="wf-container flex min-h-[calc(100vh-4rem)] flex-col justify-center py-12">
        <div className="mx-auto w-full max-w-2xl">
          <Link href="/" className="mb-5 inline-block text-xs font-medium underline underline-offset-4 hover:text-[var(--color-accent)]">
            Back to sale board
          </Link>

          <section className="wf-plate" style={{ boxShadow: "var(--shadow-card)" }}>
            <div className="flex items-center justify-between border-b-2 border-[var(--color-ink)] px-6 py-4">
              <span className="text-sm font-extrabold">Virtual waiting room</span>
              <span
                className="px-2.5 py-1 text-xs font-extrabold"
                style={{
                  background: admitted ? "var(--color-accent)" : "var(--color-accent-2)",
                  color: admitted ? "var(--color-accent-ink)" : "var(--color-ink)",
                }}
              >
                {admitted ? "Admitted" : "In queue"}
              </span>
            </div>

            <div className="p-6 sm:p-8">
              <h1 className="text-3xl font-extrabold leading-tight tracking-[var(--tracking-display)] sm:text-4xl">
                {admitted ? "Gate open. Proceed to seats." : "Hold your place in line."}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[var(--color-ink-2)]">
                {admitted
                  ? "Your signed Admission Token binds this session to the event and unlocks atomic seat holds."
                  : "Positions advance strictly FIFO from Redis sorted sets so bots cannot bypass the queue."}
              </p>

              <div className="mt-7 grid grid-cols-2">
                <div className="wf-plate-ink p-5">
                  <div className="text-xs text-[var(--color-rule)]">Queue position</div>
                  <div className="mt-1 text-3xl wf-figure-amber sm:text-4xl">
                    {admitted ? "GATE 1" : `#${position}`}
                  </div>
                </div>
                <div className="wf-plate -ml-[2px] p-5">
                  <div className="text-xs text-[var(--color-muted)]">Waiting total</div>
                  <div className="mt-1 text-3xl font-extrabold sm:text-4xl">{total}</div>
                </div>
              </div>

              {/* Discrete departure-board progress blocks */}
              <div className="mt-7" aria-label="Queue progress">
                <div className="grid grid-cols-12 gap-1">
                  {Array.from({ length: blocks }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-3 border-2 border-[var(--color-ink)]"
                      style={{
                        background:
                          idx < filledBlocks
                            ? admitted
                              ? "var(--color-accent)"
                              : "var(--color-ink)"
                            : "transparent",
                      }}
                    />
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-xs text-[var(--color-muted)]">
                  <span>{admitted ? "Token verified" : "Waiting for next admission batch"}</span>
                  <span>{Math.round((filledBlocks / blocks) * 100)}%</span>
                </div>
              </div>

              {token && (
                <div className="mt-6 border-2 border-[var(--color-ink)] bg-[var(--color-paper-2)] p-3 text-xs break-all">
                  <span className="font-extrabold">Admission token: </span>
                  <span>{token}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!admitted}
                onClick={() => router.push(`/events/${id}`)}
                className="wf-btn wf-btn-primary mt-7 w-full"
              >
                {admitted ? "Select seats now" : "Waiting for token"}
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
