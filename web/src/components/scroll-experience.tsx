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
 * Dimensional layered hero: background photograph, scrim, and headline move
 * on independent GPU-composited planes as the visitor scrolls.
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
  const fgRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const update = () => {
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
      if (bgRef.current) {
        const y = Math.round(progress * 90);
        const scale = (1 + progress * 0.08).toFixed(4);
        bgRef.current.style.transform = `translate3d(0, ${y}px, 0) scale(${scale})`;
      }
      if (fgRef.current) {
        const y = Math.round(progress * -28);
        const op = Math.max(0.25, 1 - progress * 0.85).toFixed(3);
        fgRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
        fgRef.current.style.opacity = op;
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
      className="op-photo-pass op-grain relative min-h-[540px] sm:min-h-[640px]"
    >
      <div
        ref={bgRef}
        className="pointer-events-none absolute inset-[-6%] will-change-transform"
      >
        <img
          src={photoSrc}
          alt={photoAlt}
          width={2300}
          height={1530}
          className="h-full w-full object-cover object-[45%_35%]"
        />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, oklch(17% 0.008 60 / 0.30) 0%, oklch(17% 0.008 60 / 0.72) 66%, oklch(17% 0.008 60 / 0.94) 100%)",
        }}
      />
      <div
        ref={fgRef}
        className="op-container relative z-10 flex min-h-[540px] flex-col justify-end py-14 will-change-transform sm:min-h-[640px] sm:py-20"
      >
        {children}
      </div>
    </section>
  );
}

/**
 * Signature move: physical two-pass screenprint ticket that slides into
 * registration along the perforation seam on scroll and responds gently to pointer tilt.
 */
export function RegistrationTicket({
  main,
  stub,
}: {
  main: React.ReactNode;
  stub: React.ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stubRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const update = () => {
      const el = wrapRef.current;
      const st = stubRef.current;
      if (!el || !st) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // Offset settles from +26px down to 0px as the ticket reaches center viewport.
      const ratio = Math.min(1, Math.max(0, (vh * 0.92 - rect.top) / (vh * 0.55)));
      const offset = Math.round((1 - ratio) * 26);
      st.style.transform = `translate3d(0, ${offset}px, 0)`;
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

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reduced || e.pointerType !== "mouse") return;
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -5;
    const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 6;
    el.style.transform = `perspective(1100px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
  }

  function onPointerLeave() {
    const el = wrapRef.current;
    if (el) el.style.transform = "perspective(1100px) rotateX(0deg) rotateY(0deg)";
  }

  return (
    <div
      ref={wrapRef}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className="op-grain relative grid overflow-visible transition-transform duration-150 will-change-transform sm:grid-cols-[1fr_144px]"
    >
      <div className="op-pass-2">{main}</div>
      <div ref={stubRef} className="will-change-transform">
        {stub}
      </div>
    </div>
  );
}

/**
 * Peak scroll moment: full-bleed concert crowd photograph unveiled via a
 * clip-path curtain wipe as the visitor reaches the center of the page.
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
      const p = Math.min(1, Math.max(0, (vh - rect.top) / (vh * 0.72)));
      const inset = ((1 - p) * 14).toFixed(2);
      frame.style.clipPath = `inset(0 ${inset}% 0 ${inset}%)`;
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
    <section ref={ref} className="bg-[var(--color-ink)] py-8 sm:py-12">
      <div
        ref={frameRef}
        className="op-photo-pass op-grain relative mx-auto min-h-[380px] w-full max-w-[1440px] sm:min-h-[460px]"
      >
        <img
          src={photoSrc}
          alt={photoAlt}
          width={6016}
          height={4016}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, oklch(17% 0.008 60 / 0.88) 0%, oklch(17% 0.008 60 / 0.48) 55%, oklch(17% 0.008 60 / 0.75) 100%)",
          }}
        />
        <div className="op-container relative z-10 flex min-h-[380px] flex-col justify-center py-14 sm:min-h-[460px]">
          {children}
        </div>
      </div>
    </section>
  );
}
