"use client";

import { ReactLenis, useLenis } from "lenis/react";
import { useEffect, useMemo, useState } from "react";

function useReducedMotionPreference() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mediaQuery.matches);
    update();
    mediaQuery.addEventListener("change", update);
    return () => mediaQuery.removeEventListener("change", update);
  }, []);

  return prefersReducedMotion;
}

/**
 * Runs Lenis frames only while it is animating, instead of `autoRaf`'s endless loop.
 * Wheel input and programmatic scrolling both start through `scrollTo`; native scrolling needs no frames.
 */
function LenisFrameLoop() {
  const lenis = useLenis();

  useEffect(() => {
    if (!lenis) {
      return;
    }

    let frame = 0;
    const tick = (time: number) => {
      lenis.time ||= time - 1000 / 60; // first frame after a sleep advances one frame, not the whole nap
      lenis.raf(time);
      if (lenis.isScrolling === "smooth") {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        lenis.time = 0;
      }
    };
    const wake = () => {
      frame ||= requestAnimationFrame(tick);
    };

    const scrollTo = lenis.scrollTo;
    lenis.scrollTo = (...args: Parameters<typeof scrollTo>) => {
      scrollTo.apply(lenis, args);
      wake();
    };
    wake();

    return () => {
      lenis.scrollTo = scrollTo;
      cancelAnimationFrame(frame);
    };
  }, [lenis]);

  return null;
}

export function MotionRoot({ children }: { children: React.ReactNode }) {
  const prefersReducedMotion = useReducedMotionPreference();
  const options = useMemo(
    () =>
      prefersReducedMotion
        ? { autoRaf: false, duration: 0 }
        : {
            autoRaf: false,
            smoothWheel: true,
            lerp: 0.2,
            wheelMultiplier: 1.28,
            touchMultiplier: 1,
            syncTouch: false,
            gestureOrientation: "vertical" as const,
          },
    [prefersReducedMotion],
  );

  return (
    <ReactLenis root options={options}>
      <LenisFrameLoop />
      {children}
    </ReactLenis>
  );
}
