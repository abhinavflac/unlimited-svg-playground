type Layout = {
  name: "desktop" | "tablet" | "phone";
  vb: [number, number];
  xs: number[];
  ys: number[];
  gap: number;
  arm: number;
};

const LAYOUTS: Layout[] = [
  { name: "desktop", vb: [1728, 958], xs: [437.5, 864.5, 1290.5], ys: [318.5, 637.5], gap: 21, arm: 5.5 },
  { name: "tablet", vb: [834, 1194], xs: [278.5, 556.5], ys: [298.33, 596.34, 894.35], gap: 21, arm: 5.5 },
  { name: "phone", vb: [393, 852], xs: [131.5, 262.5], ys: [213.5, 426.5, 639.5], gap: 17, arm: 4.45 },
];

export function GridBackground() {
  return (
    <div className="gb" aria-hidden="true">
      {LAYOUTS.map(({ name, vb, xs, ys, gap, arm }) => (
        <svg
          key={name}
          className={`gb__svg gb__svg--${name}`}
          viewBox={`0 0 ${vb[0]} ${vb[1]}`}
          preserveAspectRatio="xMidYMid slice"
        >
          {xs.map((x) => (
            <line key={`v${x}`} className="gb__line" x1={x} x2={x} y1={0} y2={vb[1]} />
          ))}
          {ys.map((y) => (
            <line key={`h${y}`} className="gb__line" x1={0} x2={vb[0]} y1={y} y2={y} />
          ))}
          {xs.flatMap((x) =>
            ys.map((y) => (
              <g key={`p${x}-${y}`}>
                <rect className="gb__gap" x={x - gap / 2} y={y - gap / 2} width={gap} height={gap} />
                <line className="gb__plus" x1={x} x2={x} y1={y - arm} y2={y + arm} />
                <line className="gb__plus" x1={x - arm} x2={x + arm} y1={y} y2={y} />
              </g>
            ))
          )}
        </svg>
      ))}
    </div>
  );
}
