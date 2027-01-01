"use client";

import { useEffect, useRef, useState } from "react";

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * Hairline scroll scrubber locked directly below the sticky header.
 */
export function ScrollProgressBar() {
  const barRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const update = () => {
      const el = barRef.current;
      if (!el) return;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, window.scrollY / max));
      el.style.transform = `scaleX(${p.toFixed(4)})`;
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reduced]);

  return (
    <div aria-hidden="true" className="pointer-events-none h-[3px] w-full bg-white/10">
      <div
        ref={barRef}
        className="h-full w-full origin-left"
        style={{
          transform: "scaleX(0)",
          background: "linear-gradient(90deg, var(--color-accent), var(--color-accent-2))",
        }}
      />
    </div>
  );
}

/**
 * Act 1: Deep dimensional parallax hero with 3 independently moving planes.
 */
export function LayeredHero({
  photoSrc,
  photoAlt,
  children,
}: {
  photoSrc: string;
  photoAlt: string;
  children: React.ReactNode;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const washRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const update = () => {
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
      if (bgRef.current) {
        bgRef.current.style.transform = `translate3d(0, ${Math.round(p * 175)}px, 0) scale(${(1 + p * 0.16).toFixed(4)})`;
      }
      if (washRef.current) {
        washRef.current.style.transform = `translate3d(${Math.round(p * -45)}px, ${Math.round(p * 95)}px, 0)`;
      }
      if (fgRef.current) {
        fgRef.current.style.transform = `translate3d(0, ${Math.round(p * -64)}px, 0)`;
        fgRef.current.style.opacity = Math.max(0.15, 1 - p * 1.15).toFixed(3);
      }
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, [reduced]);

  return (
    <section
      ref={sectionRef}
      className="op-photo-pass op-grain relative min-h-[82svh] sm:min-h-[88svh]"
    >
      <div
        ref={bgRef}
        className="pointer-events-none absolute inset-[-10%] will-change-transform"
      >
        <img
          src={photoSrc}
          alt={photoAlt}
          width={2300}
          height={1530}
          className="h-full w-full object-cover object-[45%_32%]"
        />
      </div>
      {/* Independent atmospheric teal/orange pass plane */}
      <div
        ref={washRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 will-change-transform"
        style={{
          background:
            "radial-gradient(ellipse 65% 55% at 78% 72%, oklch(65% 0.12 212 / 0.28), transparent 68%), radial-gradient(ellipse 45% 40% at 18% 84%, oklch(71% 0.19 50 / 0.22), transparent 66%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, oklch(17% 0.008 60 / 0.26) 0%, oklch(17% 0.008 60 / 0.72) 64%, oklch(17% 0.008 60 / 0.96) 100%)",
        }}
      />
      <div
        ref={fgRef}
        className="op-container relative z-10 flex min-h-[82svh] flex-col justify-end py-14 will-change-transform sm:min-h-[88svh] sm:py-20"
      >
        {children}
      </div>
    </section>
  );
}

/**
 * Act 2 (Signature Move): Pinned 180vh scroll stage where the two-pass ADMIT ONE
 * screenprint ticket snaps into exact print registration as your wheel turns,
 * while three invariant cues activate in sequence beside it.
 */
export function PinnedTicketStage({
  heading,
  description,
  cta,
  ticketMain,
  ticketStub,
}: {
  heading: string;
  description: string;
  cta: React.ReactNode;
  ticketMain: React.ReactNode;
  ticketStub: React.ReactNode;
}) {
  const stageRef = useRef<HTMLElement>(null);
  const ticketRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const stubRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      setStep(2);
      return;
    }
    let raf = 0;
    const update = () => {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const totalScroll = Math.max(1, el.offsetHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, -rect.top / totalScroll));

      // Registration snap completes by p = 0.52
      const reg = Math.min(1, p / 0.52);
      const ease = 1 - Math.pow(1 - reg, 3);
      const mainX = Math.round((1 - ease) * -38);
      const stubY = Math.round((1 - ease) * 64);
      const stubX = Math.round((1 - ease) * 18);
      const tilt = ((1 - ease) * -2.2).toFixed(2);
      const scale = (0.94 + ease * 0.06).toFixed(4);

      if (mainRef.current) {
        mainRef.current.style.transform = `translate3d(${mainX}px, 0, 0)`;
      }
      if (stubRef.current) {
        stubRef.current.style.transform = `translate3d(${stubX}px, ${stubY}px, 0)`;
      }
      if (ticketRef.current) {
        ticketRef.current.style.transform = `rotate(${tilt}deg) scale(${scale})`;
      }

      if (p < 0.34) setStep(0);
      else if (p < 0.68) setStep(1);
      else setStep(2);
    };

    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, [reduced]);

  const cues = [
    { label: "01 Queue gate", text: "Redis sorted sets assign strict FIFO position." },
    { label: "02 Atomic hold", text: "PostgreSQL commits all seats or returns 409." },
    { label: "03 Self-heal", text: "Outbox relay and reconciler recover dropped callbacks." },
  ];

  return (
    <section
      ref={stageRef}
      className="relative bg-[var(--color-paper)] lg:h-[185vh]"
    >
      <div className="op-container flex items-center py-16 lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:py-0">
        <div className="w-full border-t-4 border-[var(--color-ink)] pt-8">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:items-center">
            <div className="min-w-0">
              <h2 className="op-display text-3xl text-[var(--color-ink)] sm:text-5xl">
                {heading}
              </h2>
              <p className="mt-4 max-w-sm text-base leading-relaxed text-[var(--color-ink-2)]">
                {description}
              </p>

              <ul className="mt-7 divide-y divide-[var(--color-rule)] border-y-2 border-[var(--color-ink)] text-sm">
                {cues.map((cue, idx) => (
                  <li
                    key={cue.label}
                    className="flex items-start justify-between gap-4 py-3 transition-opacity duration-200"
                    style={{ opacity: idx <= step ? 1 : 0.28 }}
                  >
                    <span className="op-label shrink-0 font-semibold text-[var(--color-ink)]">
                      {cue.label}
                    </span>
                    <span className="text-right text-xs text-[var(--color-ink-2)]">
                      {cue.text}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-7">{cta}</div>
            </div>

            <div
              ref={ticketRef}
              className="op-grain relative grid will-change-transform sm:grid-cols-[1fr_148px]"
            >
              <div ref={mainRef} className="op-pass-2 will-change-transform">
                {ticketMain}
              </div>
              <div ref={stubRef} className="will-change-transform">
                {ticketStub}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Act 3 (Lateral Pan): Vertical scroll drives a horizontal strip of
 * architecture plates sideways across the viewport.
 */
export function HorizontalFlowRail() {
  const wrapRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const plates = [
    { code: "FIFO", title: "Waiting room", body: "Signed Admission Tokens block queue bypass at the gateway.", tone: "op-pass-1" },
    { code: "ACID", title: "Atomic hold", body: "Sorted seat IDs prevent deadlocks under overlapping requests.", tone: "bg-[var(--color-paper)] text-[var(--color-ink)]" },
    { code: "NATS", title: "Outbox relay", body: "SKIP LOCKED workers publish with Nats-Msg-Id deduplication.", tone: "op-pass-2" },
    { code: "HEAL", title: "Reconciliation", body: "Charged orders with dropped callbacks settle automatically.", tone: "bg-[var(--color-paper-2)] text-[var(--color-ink)]" },
  ];

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const update = () => {
      const el = wrapRef.current;
      const track = trackRef.current;
      if (!el || !track) return;
      const rect = el.getBoundingClientRect();
      const total = Math.max(1, el.offsetHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, -rect.top / total));
      const maxShift = Math.max(0, track.scrollWidth - window.innerWidth + 80);
      track.style.transform = `translate3d(${-Math.round(p * maxShift)}px, 0, 0)`;
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reduced]);

  return (
    <section ref={wrapRef} className="bg-[var(--color-ink)] text-[var(--color-paper)] lg:h-[175vh]">
      <div className="flex flex-col justify-center overflow-x-clip py-16 lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:py-0">
        <div className="op-container mb-8 flex flex-wrap items-end justify-between gap-4">
          <h2 className="op-display text-3xl text-[var(--color-paper)] sm:text-5xl">
            Built to survive the spike.
          </h2>
          <p className="max-w-xs text-sm text-[var(--color-paper)]/75">
            Four guarantees that hold even when Redis restarts mid-sale.
          </p>
        </div>

        <div
          ref={trackRef}
          className="flex gap-5 px-5 will-change-transform sm:px-10 max-lg:overflow-x-auto max-lg:pb-2"
        >
          {plates.map((plate) => (
            <article
              key={plate.code}
              className={`${plate.tone} flex min-h-[260px] w-[300px] shrink-0 flex-col justify-between p-7 sm:min-h-[300px] sm:w-[390px]`}
            >
              <div className="op-display text-5xl sm:text-6xl">{plate.code}</div>
              <div>
                <h3 className="op-display text-xl sm:text-2xl">{plate.title}</h3>
                <p className="mt-2 text-sm leading-relaxed opacity-85">{plate.body}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Act 4 (Peak): Dramatic clip-path curtain wipe + subtle zoom settle.
 */
export function CurtainPeak({
  photoSrc,
  photoAlt,
  children,
}: {
  photoSrc: string;
  photoAlt: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const update = () => {
      const el = ref.current;
      const frame = frameRef.current;
      if (!el || !frame) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const p = Math.min(1, Math.max(0, (vh - rect.top) / (vh * 0.78)));
      const inset = ((1 - p) * 20).toFixed(2);
      frame.style.clipPath = `inset(0 ${inset}% 0 ${inset}%)`;
      if (imgRef.current) {
        imgRef.current.style.transform = `scale(${(1.18 - p * 0.18).toFixed(4)})`;
      }
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, [reduced]);

  return (
    <section ref={ref} className="bg-[var(--color-ink)] py-8 sm:py-14">
      <div
        ref={frameRef}
        className="op-photo-pass op-grain relative mx-auto min-h-[420px] w-full max-w-[1440px] will-change-[clip-path] sm:min-h-[520px]"
      >
        <img
          ref={imgRef}
          src={photoSrc}
          alt={photoAlt}
          width={6016}
          height={4016}
          className="absolute inset-0 h-full w-full object-cover object-center will-change-transform"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, oklch(17% 0.008 60 / 0.9) 0%, oklch(17% 0.008 60 / 0.42) 56%, oklch(17% 0.008 60 / 0.78) 100%)",
          }}
        />
        <div className="op-container relative z-10 flex min-h-[420px] flex-col justify-center py-14 sm:min-h-[520px]">
          {children}
        </div>
      </div>
    </section>
  );
}
