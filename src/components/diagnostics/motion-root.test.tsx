import { act, render } from "@testing-library/react";
import { useLenis } from "lenis/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MotionRoot } from "@/components/diagnostics/motion-root";

// Manual frame clock and a scrollable 4000px page, around the real Lenis.
let queue = new Map<number, FrameRequestCallback>();
let nextId = 0;
let now = 1000;
let scrollY = 0;
let reduced = false;
let motionListeners: Array<() => void> = [];
let lenis: ReturnType<typeof useLenis>;

function step() {
  const due = [...queue.values()];
  queue.clear();
  now += 16;
  act(() => due.forEach((callback) => callback(now)));
}

/** Runs frames until nothing asks for another one; returns how many ran. */
function settle() {
  let frames = 0;
  while (queue.size > 0 && frames < 500) {
    step();
    frames += 1;
  }
  return frames;
}

function nativeScroll(top: number) {
  scrollY = top;
  window.dispatchEvent(new Event("scroll"));
}

function wheel(deltaY = 100) {
  act(() => {
    document.body.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
  });
}

function Probe() {
  const instance = useLenis();
  useEffect(() => {
    lenis = instance;
  }, [instance]);
  return null;
}

const mount = () =>
  render(
    <MotionRoot>
      <Probe />
    </MotionRoot>,
  );

beforeEach(() => {
  queue = new Map();
  scrollY = 0;
  reduced = false;
  motionListeners = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    queue.set(++nextId, callback);
    return nextId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => queue.delete(id));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return reduced;
    },
    addEventListener: (_: string, listener: () => void) => motionListeners.push(listener),
    removeEventListener: () => {},
  }));
  vi.stubGlobal("scrollTo", (options: ScrollToOptions) => {
    scrollY = options.top ?? scrollY;
  });
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
  // jsdom's window fails Lenis's `instanceof Window`, so it is measured like an element
  Object.defineProperty(window, "clientHeight", { configurable: true, get: () => 800 });
  Object.defineProperty(window, "scrollHeight", { configurable: true, get: () => 4000 });
});

afterEach(() => vi.unstubAllGlobals());

describe("MotionRoot scroll loop", () => {
  it("asks for no frames while idle", () => {
    mount();
    settle();
    expect(queue.size).toBe(0);
  });

  it("wakes on wheel, eases to the target, then sleeps again", () => {
    mount();
    settle();

    for (const target of [128, 256]) {
      const start = scrollY;
      wheel();
      step();
      // moves on the very first frame, without jumping after any length of sleep
      expect(scrollY - start).toBeGreaterThan(0);
      expect(scrollY - start).toBeLessThan(80);
      expect(settle()).toBeGreaterThan(3);
      expect(scrollY).toBe(target);
      expect(queue.size).toBe(0);
      now += 60_000;
    }
  });

  it("wakes for a programmatic scrollTo", () => {
    mount();
    settle();
    act(() => lenis?.scrollTo(900));
    expect(settle()).toBeGreaterThan(3);
    expect(scrollY).toBe(900);
  });

  it("follows native scrolling without frames and wheels on from there", () => {
    mount();
    settle();
    act(() => nativeScroll(900));
    expect(queue.size).toBe(0);
    wheel();
    settle();
    expect(scrollY).toBe(1028);
  });

  it("keeps working when the reduced motion preference changes", () => {
    mount();
    settle();
    reduced = true;
    act(() => motionListeners.forEach((listener) => listener()));
    settle();
    expect(queue.size).toBe(0);
    wheel();
    settle();
    expect(scrollY).toBeGreaterThan(0);
    expect(queue.size).toBe(0);
  });

  it("leaves no frame behind on unmount mid-scroll", () => {
    const view = mount();
    settle();
    wheel();
    view.unmount();
    expect(queue.size).toBe(0);
  });
});
