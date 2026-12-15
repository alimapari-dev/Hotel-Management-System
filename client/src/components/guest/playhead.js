import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { cropCenter, endFrame, frameAt, neighborhood, source } from "./walkManifest.js";

gsap.registerPlugin(ScrollTrigger);

// Track instantaneous input separately from the last painted frame. A late network
// response can fill a gap but can never drive the camera back to an old target.
export function playhead({ scroller, canvas, reel, reduced, startAtEnd, notify, error }) {
  const ctx = canvas.getContext("2d", { alpha: false });
  const constrained = navigator.connection?.saveData || navigator.deviceMemory <= 4;
  const compact = constrained || window.innerWidth <= 850;
  const cap = compact ? 10 : 16;
  const decoded = new Map(),
    pending = new Map(),
    failed = new Set();
  let goal = startAtEnd ? endFrame : 0,
    display = goal,
    painted = -1,
    direction = 1;
  let raf,
    disposed = false,
    dirty = true,
    lastError = false,
    queue = [],
    wanted = new Set();
  const request = () => {
    if (!disposed && !raf) raf = requestAnimationFrame(tick);
  };
  function size() {
    const scale = Math.min(devicePixelRatio || 1, (compact ? 768 : 1600) / Math.max(1, canvas.clientWidth));
    canvas.width = Math.round(canvas.clientWidth * scale);
    canvas.height = Math.round(canvas.clientHeight * scale);
    dirty = true;
    request();
  }
  function pump() {
    while (!disposed && pending.size < (compact ? 3 : 5) && queue.length) {
      const n = queue.shift();
      if (decoded.has(n) || pending.has(n) || failed.has(n)) continue;
      const controller = new AbortController();
      pending.set(n, controller);
      async function decode(small) {
        const r = await fetch(source(reel, n, small), { signal: controller.signal });
        if (!r.ok) throw Error("Frame unavailable");
        const blob = await r.blob();
        if (typeof createImageBitmap === "function") return createImageBitmap(blob);
        const image = new Image();
        image.src = URL.createObjectURL(blob);
        try {
          await image.decode();
        } finally {
          URL.revokeObjectURL(image.src);
        }
        image.close = () => image.removeAttribute("src");
        return image;
      }
      decode(compact)
        .catch((e) => {
          if (controller.signal.aborted) throw e;
          return decode(!compact);
        })
        .then((bitmap) => {
          if (disposed || controller.signal.aborted || !wanted.has(n)) return bitmap.close();
          if (decoded.size === cap) {
            const oldest = [...decoded.keys()].find((i) => !wanted.has(i));
            decoded.get(oldest).close();
            decoded.delete(oldest);
          }
          decoded.set(n, bitmap);
          request();
        })
        .catch(() => {
          if (!disposed && !controller.signal.aborted) {
            failed.add(n);
            request();
          }
        })
        .finally(() => {
          pending.delete(n);
          if (!disposed && controller.signal.aborted && wanted.has(n) && !decoded.has(n)) queue.unshift(n);
          pump();
        });
    }
  }
  function prepare(n) {
    const candidates = reduced || (constrained && n === endFrame) ? [n] : neighborhood(n, direction, cap);
    wanted = new Set(candidates);
    queue = candidates.filter((i) => !decoded.has(i) && !pending.has(i));
    pump();
  }
  function tick() {
    raf = 0;
    if (disposed) return;
    const delta = goal - display;
    if (Math.abs(delta) < 0.65 || reduced) display = goal;
    else {
      display += delta * 0.42;
      request();
    }
    const unavailable = failed.has(goal);
    if (lastError !== unavailable) {
      lastError = unavailable;
      error(unavailable);
    }
    // Avoid flashing a speculative neighbor when the opening frame is still decoding.
    if (painted < 0 && !unavailable && !decoded.has(goal)) return;
    if (painted < 0) display = goal;
    const n = Math.round(display);
    let nearest = dirty ? -1 : painted;
    for (const i of decoded.keys()) {
      if (nearest === -1 || Math.abs(n - i) < Math.abs(n - nearest)) nearest = i;
    }
    if (nearest === -1 || (!dirty && nearest === painted)) return;
    const bitmap = decoded.get(nearest);
    const zoom = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const w = bitmap.width * zoom,
      h = bitmap.height * zoom;
    ctx.drawImage(
      bitmap,
      (canvas.width - w) * cropCenter(nearest, canvas.width / canvas.height),
      (canvas.height - h) / 2,
      w,
      h,
    );
    dirty = false;
    painted = nearest;
    canvas.dataset.frame = String(painted);
    notify(painted);
  }
  function target(n) {
    if (goal === n) return;
    if (Math.abs(n - goal) > cap) {
      for (const [i, c] of pending) if (Math.abs(i - n) > cap) c.abort();
    }
    direction = Math.sign(n - goal);
    goal = n;
    prepare(n);
    request();
  }
  const max = () => scroller.scrollHeight - scroller.clientHeight;
  scroller.scrollTop = startAtEnd ? max() : 0;
  const trigger = ScrollTrigger.create({
    scroller,
    start: 0,
    end: max,
    invalidateOnRefresh: true,
    onUpdate: (self) => target(frameAt(self.progress)),
  });
  function seek(progress) {
    scroller.scrollTop = max() * progress;
    trigger.update();
    target(frameAt(progress));
  }
  const observer = new ResizeObserver(() => {
    size();
    trigger.refresh();
  });
  observer.observe(scroller);
  size();
  prepare(goal);
  return {
    seek,
    retry() {
      failed.clear();
      prepare(goal);
      request();
    },
    dispose() {
      disposed = true;
      trigger.kill();
      observer.disconnect();
      cancelAnimationFrame(raf);
      for (const c of pending.values()) c.abort();
      for (const bitmap of decoded.values()) bitmap.close();
      decoded.clear();
    },
  };
}
