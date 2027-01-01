"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/types";

const QUEUE_PHOTO =
  "https://upload.wikimedia.org/wikipedia/commons/thumb/8/85/Beach-Please-2022-crowd-stage-lights-night-performance.jpg/1280px-Beach-Please-2022-crowd-stage-lights-night-performance.jpg";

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
            const generated = "buyer-" + crypto.randomUUID().slice(0, 8);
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
            // Keep polling on transient error
          }
        }, 1500);
        return () => clearInterval(poll);
      }

      const sim = setInterval(() => {
        setPosition((prev) => {
          const next = Math.max(0, prev - 14);
          if (next === 0) {
            const tok = "adm_sandbox_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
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
  const progressPct = admitted ? 100 : Math.max(12, Math.round(((42 - position) / 42) * 100));

  return (
    <div className="min-h-screen bg-[var(--color-paper)]">
      <header className="bg-[var(--color-ink)] text-[var(--color-paper)]">
        <div className="op-container flex h-16 items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 op-display text-lg text-[var(--color-paper)]">
            <img src="/logo-mark-dark.png" alt="SeatRush" width={34} height={34} className="h-8 w-8 object-contain" />
            <span>SeatRush</span>
          </Link>
          <span className="op-label text-xs text-[var(--color-paper)]/80">
            {mode === "live" ? "Live Redis queue" : "Sandbox queue"}
          </span>
        </div>
      </header>

      <main className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-2">
        {/* Left: Real Festival Crowd Photo with Monumental Queue Position */}
        <section className="op-photo-pass op-grain relative flex min-h-[340px] flex-col justify-between p-8 sm:p-12 lg:min-h-full">
          <img
            src={QUEUE_PHOTO}
            alt="Festival stage light beams over a large crowd at night"
            width={6016}
            height={4016}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, oklch(17% 0.008 60 / 0.35) 0%, oklch(17% 0.008 60 / 0.85) 100%)",
            }}
          />

          <div className="relative z-10 flex items-center justify-between text-xs text-[var(--color-paper)]/85">
            <Link href="/" className="font-semibold underline underline-offset-4 hover:text-white">
              Back to bill
            </Link>
            <span>Grand Arena</span>
          </div>

          <div className="relative z-10 mt-auto pt-16">
            <div className="op-label text-sm text-[var(--color-paper)]/80">
              {admitted ? "Status" : "Current position"}
            </div>
            <div className="op-display mt-2 text-6xl text-[var(--color-paper)] sm:text-8xl">
              {admitted ? "Open" : `#${position}`}
            </div>
            <p className="mt-3 text-sm text-[var(--color-paper)]/85">
              {total} fans in line. Strict FIFO admission.
            </p>
          </div>
        </section>

        {/* Right: Clean Editorial Paper Panel — Zero Box Slop */}
        <section className="flex flex-col justify-center px-6 py-12 sm:px-14 lg:px-16">
          <div className="max-w-lg">
            <div className="border-t-4 border-[var(--color-ink)] pt-6">
              <h1 className="op-display text-3xl text-[var(--color-ink)] sm:text-5xl">
                {admitted ? "You are in." : "Hold your place."}
              </h1>
              <p className="mt-4 text-base leading-relaxed text-[var(--color-ink-2)]">
                {admitted
                  ? "Your signed Admission Token unlocks atomic seat holds inside the venue map."
                  : "Keep this tab open. Positions advance automatically in FIFO order."}
              </p>

              {/* Progress Strip */}
              <div className="mt-10" aria-label="Queue progress">
                <div className="h-4 w-full bg-[var(--color-paper-3)]">
                  <div
                    className={`h-full ${admitted ? "op-pass-1" : "op-pass-2"}`}
                    style={{
                      transform: `scaleX(${progressPct / 100})`,
                      transformOrigin: "left",
                      transition: "transform 300ms steps(8)",
                    }}
                  />
                </div>
                <div className="mt-2.5 flex justify-between text-xs font-semibold text-[var(--color-muted)]">
                  <span>{admitted ? "Token verified" : "Advancing queue batch"}</span>
                  <span>{progressPct}%</span>
                </div>
              </div>

              {/* Clean Ruled Readout */}
              <dl className="mt-8 divide-y divide-[var(--color-rule)] border-y-2 border-[var(--color-ink)] text-sm">
                <div className="flex items-center justify-between py-3.5">
                  <dt className="text-[var(--color-muted)]">Queue order</dt>
                  <dd className="font-semibold">FIFO sorted set</dd>
                </div>
                <div className="flex items-center justify-between py-3.5">
                  <dt className="text-[var(--color-muted)]">Queue total</dt>
                  <dd className="font-semibold">{total}</dd>
                </div>
                {token && (
                  <div className="flex flex-col gap-1 py-3.5">
                    <dt className="text-[var(--color-muted)]">Admission token</dt>
                    <dd className="break-all text-xs font-semibold">{token}</dd>
                  </div>
                )}
              </dl>

              <div className="mt-9">
                <button
                  type="button"
                  disabled={!admitted}
                  onClick={() => router.push(`/events/${id}`)}
                  className="op-btn op-btn-primary w-full"
                >
                  {admitted ? "Select seats now" : "Waiting for token"}
                </button>
              </div>
            </div>

            <p className="mt-10 text-xs text-[var(--color-muted)]">
              Photograph:{" "}
              <a
                href="https://commons.wikimedia.org/wiki/File:Beach-Please-2022-crowd-stage-lights-night-performance.jpg"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-[var(--color-ink)]"
              >
                PinkBeachPlanet
              </a>{" "}
              (CC BY-SA 4.0, Wikimedia Commons)
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
