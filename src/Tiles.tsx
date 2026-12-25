import { BookOpen, Brain, Puzzle, Unplug } from "lucide-react";
import { Kind, labels } from "./resources";
const types = {
  rule: [BookOpen, "#3767e9", "#edf3ff"],
  memory: [Brain, "#8954df", "#f4eeff"],
  skill: [Puzzle, "#009983", "#e4f8f3"],
  mcp: [Unplug, "#e17822", "#fff2e6"],
} as const;
export const icons = {
  rule: BookOpen,
  memory: Brain,
  skill: Puzzle,
  mcp: Unplug,
};
export const skin = (k: Kind) =>
  ({ "--accent": types[k][1], "--tint": types[k][2] }) as React.CSSProperties;
export function Badge({ k }: { k: Kind }) {
  return (
    <span className="badge" style={skin(k)}>
      {labels[k]}
    </span>
  );
}
export function Tile({ k, sm }: { k: Kind; sm?: boolean }) {
  const I = icons[k];
  return (
    <span className={"tile " + (sm ? "sm" : "")} style={skin(k)}>
      <I />
    </span>
  );
}
export function Art({ k }: { k: Kind }) {
  const [c, d, e] = {
    rule: ["#a5caff", "#588bff", "#2650e7"],
    memory: ["#ddbdff", "#ae89ff", "#7440dc"],
    skill: ["#98f4de", "#38cfb3", "#009786"],
    mcp: ["#ffdc9a", "#ffab51", "#f47c26"],
  }[k];
  return (
    <svg className="art" viewBox="0 0 115 98" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={k} x2=".75" y2="1">
          <stop stopColor={c} />
          <stop offset=".54" stopColor={d} />
          <stop offset="1" stopColor={e} />
        </linearGradient>
      </defs>
      <g
        transform="translate(5,6) rotate(-10,52,40)"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {k === "rule" && (
          <>
            <rect
              x="18"
              y="14"
              width="51"
              height="65"
              rx="9"
              fill={c}
              transform="rotate(-6 18 14)"
            />
            <rect
              x="32"
              y="10"
              width="52"
              height="66"
              rx="9"
              fill={e}
              opacity=".85"
            />
            <path
              d="M48 5H75L90 22V64Q90 73 81 73H48Q39 73 39 64V14Q39 5 48 5"
              fill="url(#rule)"
              stroke="white"
              strokeOpacity=".65"
            />
            <path d="M74 6V16Q74 22 80 22H89" fill="white" opacity=".72" />
            <path
              d="M51 30h16M51 41h26M51 52h21"
              stroke="white"
              strokeWidth="3.8"
            />
          </>
        )}
        {k === "memory" && (
          <>
            <path
              d="M26 54Q4 28 34 18Q53 -5 79 15Q106 35 83 56L87 73L69 66H47Q32 66 26 54"
              fill={c}
            />
            <path
              d="M22 25A14 14 0 0 1 36 12Q48 -2 57 12Q73 4 80 23Q94 32 86 48Q90 63 72 67Q63 80 51 70Q38 81 29 66Q14 64 15 48Q5 34 22 25"
              fill="url(#memory)"
              stroke="white"
              strokeOpacity=".7"
            />
            <path
              d="M54 13L50 69M33 27q-1 11 9 12M25 52q11-1 13 6M70 23q2 10-6 14M78 46q-13-3-13 11"
              stroke="white"
              strokeWidth="3.4"
              opacity=".9"
            />
          </>
        )}
        {k === "skill" && (
          <>
            <path
              id="piece"
              d="M15 31Q15 24 23 24H40C31 -4 67 -4 58 24H73Q80 24 80 31V44C105 34 105 68 80 60V73Q80 79 73 79H58C68 55 31 55 40 79H22Q15 79 15 72V60C40 69 40 35 15 44Z"
              fill={e}
            />
            <use
              href="#piece"
              transform="translate(4 -5)"
              style={{ fill: d }}
            />
            <path
              d="M19 26Q19 19 27 19H44C35 -9 71 -9 62 19H77Q84 19 84 26V39C109 29 109 63 84 55V68Q84 74 77 74H62C72 50 35 50 44 74H26Q19 74 19 67V55C44 64 44 30 19 39Z"
              fill="url(#skill)"
              stroke="#c8fff5"
              strokeWidth="1.4"
            />
          </>
        )}
        {k === "mcp" && (
          <>
            <path d="M56 21V47M25 66V47H87V66" stroke={d} strokeWidth="6" />
            {[
              [56, 19],
              [26, 66],
              [86, 66],
            ].map(([x, y]) => (
              <g key={x} transform={"translate(" + x + "," + y + ")"}>
                <rect x="-16" y="-14" width="32" height="32" rx="9" fill={e} />
                <rect
                  x="-14"
                  y="-17"
                  width="32"
                  height="32"
                  rx="9"
                  fill="url(#mcp)"
                  stroke="#fff3d2"
                />
                <circle cx="2" cy="-1" r="5.6" fill="white" />
              </g>
            ))}
          </>
        )}
      </g>
    </svg>
  );
}
