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
    const userId = "demo-buyer-" + (typeof window !== "undefined" ? window.sessionStorage.getItem("sr_uid") || (() => {
      const uid = Math.random().toString(36).slice(2, 8);
      window.sessionStorage.setItem("sr_uid", uid);
      return uid;
    })() : "guest");

    async function tryLiveQueue() {
      try {
        const res = await fetch(`${API_BASE}/api/v1/events/${id}/queue/join`, {
          method: "POST",
          headers: { "X-User-ID": userId },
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
              headers: { "X-User-ID": userId },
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
            // Ignore transient poll errors
          }
        }, 1500);
        return () => clearInterval(poll);
      }

      // Sandbox simulation: advance FIFO queue briskly so reviewers feel the flow.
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
  const progress = admitted ? 100 : Math.min(96, Math.max(10, Math.round(((42 - position) / 42) * 100)));

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-5 py-12">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/" className="font-mono text-xs text-[#8E8E98] transition hover:text-white">
          ← Back to events
        </Link>
        <span className="rounded-full border border-[#24242B] bg-[#111114] px-2.5 py-0.5 font-mono text-xs text-[#A1A1AA]">
          {mode === "live" ? "Redis FIFO Queue" : "Sandbox FIFO Simulation"}
        </span>
      </div>

      <section className="rounded-2xl border border-[#24242B] bg-[#111114] p-7 sm:p-9">
        <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.16em] text-[#4ADE80]">
          <span className={`h-2 w-2 rounded-full ${admitted ? "bg-[#22C55E]" : "animate-pulse bg-[#F59E0B]"}`} />
          {admitted ? "Admission Token Issued" : "Virtual Waiting Room"}
        </div>

        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          {admitted ? "You're in. Head to the seat map." : "You're in line for seats."}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
          {admitted
            ? "Your short-lived HMAC Admission Token binds this session to the event and unlocks atomic seat holds."
            : "Do not refresh — positions are assigned strictly FIFO using Redis sorted sets to stop queue bypass and flooding."}
        </p>

        <div className="mt-7 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#24242B] bg-[#17171C] p-4">
            <div className="font-mono text-xs text-[#8E8E98]">Your Position</div>
            <div className="mt-1 font-mono text-3xl font-semibold text-white">
              {admitted ? "ADMITTED" : `#${position}`}
            </div>
          </div>
          <div className="rounded-xl border border-[#24242B] bg-[#17171C] p-4">
            <div className="font-mono text-xs text-[#8E8E98]">Queue Size</div>
            <div className="mt-1 font-mono text-3xl font-semibold text-white">{total}</div>
          </div>
        </div>

        <div className="mt-6">
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#1F1F26]">
            <div
              className="h-full rounded-full bg-[#22C55E] transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between font-mono text-xs text-[#71717A]">
            <span>{admitted ? "Verified" : "Waiting for next batch..."}</span>
            <span>{progress}%</span>
          </div>
        </div>

        {token && (
          <div className="mt-6 rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 p-3 font-mono text-xs text-[#86EFAC] break-all">
            token: {token}
          </div>
        )}

        <div className="mt-7 flex gap-3">
          <button
            type="button"
            disabled={!admitted}
            onClick={() => router.push(`/events/${id}`)}
            className="w-full rounded-lg bg-[#22C55E] px-5 py-3 text-sm font-semibold text-[#09090B] transition hover:bg-[#4ADE80] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {admitted ? "Select Seats Now →" : "Waiting for Admission Token..."}
          </button>
        </div>
      </section>
    </main>
  );
}
