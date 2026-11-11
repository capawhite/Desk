type Props = { show: boolean };

const BITS = [
  "#3d6b5a",
  "#d6b04a",
  "#9a4a3a",
  "#6f8f7a",
  "#e8d5a3",
  "#2c2a26",
];

export function Celebrate({ show }: Props) {
  if (!show) return null;
  return (
    <div className="celebrate" aria-hidden>
      {BITS.concat(BITS, BITS, BITS).map((color, i) => (
        <span
          key={i}
          className="celebrate-bit"
          style={{
            left: `${4 + ((i * 17) % 92)}%`,
            animationDelay: `${(i % 8) * 0.05}s`,
            background: color,
            width: `${6 + (i % 3) * 3}px`,
            height: `${8 + (i % 4) * 2}px`,
            transform: `rotate(${i * 24}deg)`,
          }}
        />
      ))}
    </div>
  );
}
