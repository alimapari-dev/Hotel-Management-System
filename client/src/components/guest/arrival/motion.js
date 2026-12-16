import { useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { chapters, DOOR, followScroll, SKY_END, skyAt, TITLE_END } from "./path.js";

gsap.registerPlugin(ScrollTrigger);

export function useJourney(privateReady, restored, prepared) {
  const surface = useRef(null);
  // Hold the distance in CSS pixels across orientation and mobile toolbar changes.
  // Extending the page at check-in leaves the threshold at exactly the same pixel.
  const [travel] = useState(() => Math.round(Math.max(650, Math.min(1100, window.innerHeight)) * 12));
  const state = useRef({ p: restored ? 1 : 0, orbit: 0, zoom: 1 });
  const [ui, setUi] = useState({
    chapter: restored ? chapters.length - 1 : 0,
    atDoor: false,
    inRoom: restored,
    showSky: !restored,
  });
  const controls = useRef({});
  useLayoutEffect(() => {
    // A wheel gesture can arrive before the first shader compilation.
    // Retain its destination and start the follower when the poster clears.
    state.current.prepared = prepared;
    if (prepared) controls.current.resume?.();
  }, [prepared]);
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    return () => {
      history.scrollRestoration = previous;
    };
  }, []);
  useLayoutEffect(() => {
    const root = surface.current;
    const scroll = document.scrollingElement;
    const motion = state.current;
    const end = privateReady ? 1 : DOOR;
    const distance = Math.round(end * travel);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let last = "",
      navigation = null,
      ticking = false;
    let target = 0;

    function paint(p, frame = false) {
      motion.p = p;
      if (p < 0.93) {
        motion.orbit = 0;
        motion.zoom = 1;
      }
      if (p < SKY_END || motion.wasSky !== false) {
        const vars = skyAt(p);
        for (const key in vars) root.style.setProperty("--" + key, vars[key]);
        motion.wasSky = p < SKY_END;
      }
      root.style.setProperty("--progress", p.toFixed(5));
      const chapter = chapters.findLastIndex(([t]) => p >= t - 0.022);
      const atDoor = !privateReady && p >= DOOR - 0.0001;
      const inRoom = privateReady && p >= 0.9999;
      const showSky = p < SKY_END;
      const unlocked = privateReady && p >= DOOR - 0.002 && p < 0.856;
      const skyPassed = p >= TITLE_END;
      const key = [chapter, atDoor, inRoom, showSky, unlocked, skyPassed].join();
      if (last !== key) {
        last = key;
        setUi({ chapter, atDoor, inRoom, showSky, unlocked, skyPassed });
      }
      if (frame && motion.draw) motion.draw();
      else motion.invalidate?.();
    }

    // Ease the initial acceleration of discrete wheel detents. A new
    // direction immediately cancels any residual forward target.
    let aim = motion.p;
    function tick(_, deltaMs) {
      if ((aim - motion.p) * (target - motion.p) <= 0) aim = motion.p;
      aim += (target - aim) * -Math.expm1(-Math.min(deltaMs, 48) / 46);
      if (Math.abs(aim - target) < 0.00004) aim = target;
      const next = followScroll(motion.p, aim, deltaMs);
      paint(next, true);
      if (next === target) {
        gsap.ticker.remove(tick);
        ticking = false;
      }
    }
    function track(p) {
      target = p;
      if (reduced) paint(p);
      else if (!ticking && p !== motion.p && (motion.prepared || motion.p > 0)) {
        ticking = true;
        aim = motion.p;
        gsap.ticker.add(tick);
      }
    }
    function stop() {
      navigation?.kill();
      navigation = null;
    }
    // Only explicit shortcuts move the scrollbar. Wheel, trackpad and touch use
    // native page scrolling, including when the pointer is above the WebGL surface.
    function go(requested, duration) {
      stop();
      const goal = Math.max(0, Math.min(requested, end));
      // The reveal threshold may be between two physical scroll positions.
      const to = goal === SKY_END ? Math.ceil(goal * travel) : Math.round(goal * travel);
      if (reduced || duration === 0 || (!motion.prepared && goal >= DOOR)) {
        scroll.scrollTop = to;
        target = goal;
        paint(goal);
        return;
      }
      navigation = gsap.to(scroll, {
        scrollTop: to,
        duration: duration ?? Math.max(0.65, Math.abs(goal - motion.p) * 5),
        ease: goal <= SKY_END ? "power1.inOut" : "none",
        onComplete: () => {
          navigation = null;
        },
      });
    }
    controls.current = { go, reduced, resume: () => track(target) };
    go(privateReady ? (restored || reduced ? 1 : DOOR) : reduced ? DOOR : 0, 0);
    const trigger = ScrollTrigger.create({
      start: 0,
      end: distance,
      onUpdate: (self) => track(end * self.progress),
    });
    // When a restored stay has loaded, the new document height is immediately usable.
    trigger.refresh();
    for (const type of ["wheel", "touchstart", "keydown", "pointerdown"])
      window.addEventListener(type, stop, { passive: true, capture: true });
    return () => {
      trigger.kill();
      gsap.ticker.remove(tick);
      stop();
      for (const type of ["wheel", "touchstart", "keydown", "pointerdown"])
        window.removeEventListener(type, stop, true);
    };
  }, [privateReady, restored, travel]);
  return { surface, distance: Math.round(travel * (privateReady ? 1 : DOOR)), state, ui, controls };
}
