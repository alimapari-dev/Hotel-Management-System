import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Box, MapPin, Volume2, VolumeX } from "lucide-react";
import { SceneBoundary, RoomView, useMotion } from "./Room.jsx";

const Passage = lazy(() => import("./Passage.jsx"));
const stages = [
  "Arrival",
  "The resort",
  "The lobby",
  "Your stay",
  "The threshold",
  "Your room",
  "Dining",
  "Concierge",
];
const plates = ["arrival", "resort", "welcome", "welcome", "welcome", "welcome", "dining", "resort"];
const number = (n) => String(n).padStart(2, "0");
const clamp = (x) => Math.min(1, Math.max(0, x));

export function Sound() {
  const ctx = useRef();
  const [on, setOn] = useState(false);
  useEffect(
    () => () => {
      ctx.current?.close();
    },
    [],
  );
  function toggle() {
    if (on) {
      ctx.current.close();
      ctx.current = null;
      setOn(false);
      return;
    }
    const ac = new AudioContext();
    ctx.current = ac;
    const gain = ac.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.035, ac.currentTime + 2);
    gain.connect(ac.destination);
    // Soft, slowly breathing fifths with a filtered breeze.
    [146.83, 220, 293.66, 369.99, 440.25].forEach((hz, i) => {
      const osc = ac.createOscillator(),
        lfo = ac.createOscillator(),
        amp = ac.createGain(),
        depth = ac.createGain();
      osc.frequency.value = hz;
      lfo.frequency.value = 0.045 + i * 0.014;
      amp.gain.value = depth.gain.value = 0.27 / (1 + i * 0.5);
      lfo.connect(depth).connect(amp.gain);
      osc.connect(amp).connect(gain);
      lfo.start();
      osc.start();
    });
    const buffer = ac.createBuffer(1, ac.sampleRate * 5, ac.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const wind = ac.createBufferSource(),
      filter = ac.createBiquadFilter();
    wind.buffer = buffer;
    wind.loop = true;
    filter.frequency.value = 700;
    wind.connect(filter).connect(gain);
    wind.start();
    setOn(true);
  }
  return (
    window.AudioContext && (
      <button className="lr-sound" onClick={toggle} aria-pressed={on}>
        <span className="lr-circle">{on ? <Volume2 /> : <VolumeX />}</span>Sound {on ? "on" : "off"}
      </button>
    )
  );
}

export default function Journey({ personal, signed, home, openModel }) {
  const length = signed ? 8 : 3;
  const { key } = useLocation();
  const [progress, setProgress] = useState(personal ? 3 : 0);
  const scroller = useRef(null);
  const reduced = useMotion();
  const stage = Math.round(progress);
  const room = home?.room;
  const captions = [
    ["Lonavala, Maharashtra", "Escape into", "extraordinary."],
    ["The resort", "Stone, timber", "and sky."],
    ["The lobby", "Welcome to a stay", "designed around you."],
    [
      room ? room.name + " · Floor " + room.floor : "Your stay",
      "Welcome,",
      home?.guestName ? home.guestName + "." : "loading…",
    ],
    ["Floor " + (room?.floor ?? "…"), "Your private", "sanctuary awaits."],
    ["Your room", room?.name, ""],
    ["The restaurant", "Exceptional dining,", "without the wait."],
    ["Your concierge", "Everything you need.", "Exactly when you need it."],
  ];
  const [kicker, title, em] = captions[stage];
  const navigate = useNavigate();
  function enterRoom(event) {
    if (
      stage !== 5 ||
      reduced ||
      !document.startViewTransition ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    document.startViewTransition(() => flushSync(() => navigate("/guest/room")));
  }
  const go = (index, instant = false) => {
    const el = scroller.current;
    el.scrollTo({ top: index * el.clientHeight, behavior: instant || reduced ? "instant" : "smooth" });
  };
  useEffect(() => {
    go(personal ? 3 : 0, true);
  }, [key, personal]);
  useEffect(() => {
    function resize() {
      go(stage, true);
    }
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [stage]);
  function move(e) {
    if (reduced) return;
    e.currentTarget.style.setProperty("--px", (e.clientX / window.innerWidth - 0.5) * -1.3 + "%");
    e.currentTarget.style.setProperty("--py", (e.clientY / window.innerHeight - 0.5) * -1.3 + "%");
  }
  const action = [
    ["Begin journey", 1],
    ["Enter the lobby", 2],
    ["Enter my stay", signed ? 3 : "arrival"],
    ["Discover my room", 4],
    ["Enter " + (room?.name || "my room"), 5],
    ["Explore room", "room"],
    ["Today’s menu", "dining"],
    ["Open concierge", "dashboard"],
  ][stage];
  const reveal = progress >= 3.55 && progress < 5.65 && room;
  return (
    <div className="lr-journey" onPointerMove={move}>
      <div
        className="lr-scroll"
        ref={scroller}
        tabIndex={0}
        aria-label="Scroll to explore the resort"
        onScroll={(e) => {
          const el = e.currentTarget;
          const p = clamp(el.scrollTop / el.clientHeight / (length - 1)) * (length - 1);
          setProgress(reduced ? Math.round(p) : p);
        }}
      >
        {stages.slice(0, length).map((name) => (
          <div key={name} />
        ))}
      </div>
      <div className="lr-backdrop" aria-hidden="true">
        {plates.slice(0, length).map((name, i) => {
          if (i < stage - 1 || i > stage + 1) return null;
          const delta = progress - i;
          return (
            <img
              key={i}
              src={"/assets/hotel/" + name + ".webp"}
              srcSet={"/assets/hotel/" + name + "-sm.webp 780w, /assets/hotel/" + name + ".webp 1672w"}
              sizes="(max-width:600px) 760px, 100vw"
              alt=""
              fetchPriority={stage === i ? "high" : "low"}
              style={{
                opacity: clamp((delta + 0.78) / 0.56),
                transform: reduced
                  ? "none"
                  : "scale(" + (1.035 + 0.14 * clamp(delta + 0.3)) + ") translate(var(--px,0%),var(--py,0%))",
                transformOrigin: i === 0 ? "75% 60%" : "50% 52%",
              }}
            />
          );
        })}
      </div>
      {!reduced && progress > 0.08 && progress < 3.55 && (
        <SceneBoundary fallback={null}>
          <Suspense fallback={null}>
            <Passage progress={progress} />
          </Suspense>
        </SceneBoundary>
      )}
      <div className="lr-veil" />
      {reveal && (
        <div
          className={stage === 5 ? "lr-reveal" : "lr-reveal lr-passive"}
          style={{ opacity: clamp((progress - 3.55) * 3) * clamp((5.65 - progress) * 3) }}
        >
          <RoomView
            home={home}
            progress={clamp((progress - 3.7) / 1.25)}
            interactive={stage === 5 && progress > 4.94}
          />
        </div>
      )}
      <section className={"lr-copy lr-s" + stage} key={stage} aria-live="polite">
        <div className="lr-eyebrow">
          {stage === 0 && <MapPin size={16} />}
          {kicker}
        </div>
        <h1>
          <span>{title}</span> <i>{em}</i>
        </h1>
        {stage === 3 && <p>Your private sanctuary awaits.</p>}
        {stage === 4 && <p>Illustrative reconstruction</p>}
        {stage === 5 && <p>Illustrative layout · Drag to rotate</p>}
        <div className="lr-row">
          {typeof action[1] === "number" ? (
            <button className="lr-primary" onClick={() => go(action[1])}>
              {action[0]} <ArrowDown />
            </button>
          ) : (
            <Link className="lr-primary" to={"/guest/" + action[1]} onClick={enterRoom}>
              {action[0]} <ArrowUpRight />
            </Link>
          )}
          {stage === 1 ? (
            <button className="lr-link" onClick={openModel}>
              <Box />
              3D courtyard
            </button>
          ) : (
            stage !== 7 && (
              <Link className="lr-link" to="/guest/dashboard">
                Skip to concierge <ArrowUpRight />
              </Link>
            )
          )}
        </div>
      </section>
      <footer className="lr-foot">
        <Sound />
        <button className="lr-scrollprompt" onClick={() => go(stage === length - 1 ? 0 : stage + 1)}>
          <span className="lr-mouse" />
          {stage === length - 1 ? "Back to start" : "Scroll to explore"}
        </button>
        <div className="lr-steps">
          <span className="lr-count">
            {number(stage + 1)}
            <span className="lr-track">
              <span style={{ width: ((progress + 1) / length) * 100 + "%" }} />
            </span>
            <small>{number(length)}</small>
          </span>
          <button
            className="lr-circle"
            aria-label="Previous scene"
            disabled={stage === 0}
            onClick={() => go(stage - 1)}
          >
            <ArrowLeft />
          </button>
          <button
            className="lr-circle"
            aria-label={stage === length - 1 ? "Back to start" : "Next scene"}
            onClick={() => go((stage + 1) % length)}
          >
            <ArrowRight />
          </button>
        </div>
      </footer>
    </div>
  );
}
