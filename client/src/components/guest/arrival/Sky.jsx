import { ArrowDown, ArrowUpRight } from "lucide-react";

export function Mark() {
  return (
    <svg
      className="mh-mark"
      viewBox="0 0 66 50"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
    >
      <path d="M2 42h62M10 47h46M11 38V23Q11 12 33 2Q55 12 55 23V38M17 38V23Q17 15 33 8Q49 15 49 23V38" />
      <path d="M33 38C18 34 23 24 33 15C43 24 48 34 33 38ZM33 17v20M23 29l10 6 10-6M24 24l9 6 9-6" />
    </svg>
  );
}
export default function Sky({ number, onDoor, onScroll, hidden, poster }) {
  return (
    <div className="mh-sky" aria-hidden={hidden} inert={hidden || undefined}>
      {poster && <div className="mh-heaven" />}
      <div className="mh-sky-type">
        <div className="mh-sign">
          <Mark />
          <b>GRAND HYATT</b>
          <small>MUMBAI</small>
        </div>
        <div className="mh-welcome">
          <div className="mh-small">{number ? "Welcome to the guests of" : "Welcome to"}</div>
          <h1 className={!number || number.length > 4 ? "mh-long-title" : undefined}>
            {number ? (
              <>
                Room <i>Nº</i> {number}
              </>
            ) : (
              "Grand Hyatt Mumbai"
            )}
          </h1>
        </div>
        <button type="button" className="mh-skip" onClick={onDoor}>
          Skip to door <ArrowUpRight size={15} />
        </button>
        <button type="button" className="mh-begin" onClick={onScroll}>
          <span>Scroll to enter</span>
          <ArrowDown strokeWidth={1.25} />
        </button>
      </div>
    </div>
  );
}
