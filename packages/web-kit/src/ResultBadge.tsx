interface ResultBadgeProps {
  tone: 'success' | 'danger';
}

// A scalloped "seal": a circle whose radius ripples gently 12 times around.
const SEAL_PATH = (() => {
  const steps = 240;
  const points: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const r = 44 + 2.4 * Math.cos(angle * 12);
    points.push(
      `${(48 + r * Math.cos(angle)).toFixed(2)},${(48 + r * Math.sin(angle)).toFixed(2)}`,
    );
  }
  return `M${points.join('L')}Z`;
})();

/**
 * Large seal badge for result screens. With motion allowed it starts as a small
 * solid dot, grows into the seal, draws its mark, then sends out one soft ring.
 */
export function ResultBadge({ tone }: ResultBadgeProps) {
  return (
    <div className={`result-badge result-badge--${tone}`}>
      <span className="result-badge-ring" aria-hidden="true" />
      <svg
        className="result-badge-svg"
        viewBox="0 0 96 96"
        aria-hidden="true"
        focusable="false"
      >
        <path className="result-badge-seal" d={SEAL_PATH} />
        {tone === 'success' ? (
          <path
            className="result-badge-mark"
            d="M33 49.5 43.5 60 63 38"
            pathLength={1}
          />
        ) : (
          <g className="result-badge-mark-group">
            <path className="result-badge-mark" d="M48 33v18" pathLength={1} />
            <path
              className="result-badge-dot"
              d="M48 61.5h.01"
              pathLength={1}
            />
          </g>
        )}
      </svg>
    </div>
  );
}
