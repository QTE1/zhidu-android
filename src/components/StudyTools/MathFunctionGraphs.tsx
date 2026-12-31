import React from 'react';

export type MathGraphId =
  | 'mermaid_invtrig'
  | 'taylor_fan'
  | 'exp_log_pair'
  | 'exp_inv_x'
  | 'arctan_inv_x'
  | 'sgn_and_abs'
  | 'sin_inv_oscillation'
  | 'power_cusp_family'
  | 'x_exp_and_lnx_over_x'
  | 'polar_circles'
  | 'tan_and_reciprocal'
  | 'tabular_integration_diagram'
  | 'trig_hexagon';

interface PlotBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  w: number;
  h: number;
  pad?: number;
}

function makeMapper(b: PlotBounds) {
  const pad = b.pad ?? 18;
  const innerW = b.w - pad * 2;
  const innerH = b.h - pad * 2;
  const mx = (x: number) => pad + ((x - b.xMin) / (b.xMax - b.xMin)) * innerW;
  const my = (y: number) => pad + ((b.yMax - y) / (b.yMax - b.yMin)) * innerH;
  return { mx, my };
}

function samplePath(
  fn: (x: number) => number,
  x0: number,
  x1: number,
  b: PlotBounds,
  steps = 120
): string {
  const { mx, my } = makeMapper(b);
  const parts: string[] = [];
  let penDown = false;
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const y = fn(x);
    if (!Number.isFinite(y) || y < b.yMin - 0.15 * (b.yMax - b.yMin) || y > b.yMax + 0.15 * (b.yMax - b.yMin)) {
      penDown = false;
      continue;
    }
    const px = mx(x).toFixed(1);
    const py = my(y).toFixed(1);
    parts.push(`${penDown ? 'L' : 'M'}${px},${py}`);
    penDown = true;
  }
  return parts.join(' ');
}

function sampleParamPath(
  fx: (t: number) => number,
  fy: (t: number) => number,
  t0: number,
  t1: number,
  b: PlotBounds,
  steps = 120,
  close = false
): string {
  const { mx, my } = makeMapper(b);
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps;
    const px = mx(fx(t)).toFixed(1);
    const py = my(fy(t)).toFixed(1);
    parts.push(`${i === 0 ? 'M' : 'L'}${px},${py}`);
  }
  if (close) parts.push('Z');
  return parts.join(' ');
}

const Axes: React.FC<{ b: PlotBounds; showOrigin?: boolean }> = ({ b, showOrigin = true }) => {
  const { mx, my } = makeMapper(b);
  const pad = b.pad ?? 18;
  const ox = mx(0);
  const oy = my(0);
  const xVisible = b.yMin <= 0 && b.yMax >= 0;
  const yVisible = b.xMin <= 0 && b.xMax >= 0;
  return (
    <g className="text-[var(--text-muted)]" stroke="currentColor" strokeWidth="1" fill="none">
      {xVisible && (
        <>
          <line x1={pad - 6} y1={oy} x2={b.w - pad + 8} y2={oy} strokeOpacity="0.55" />
          <path d={`M${b.w - pad + 4},${oy - 3} L${b.w - pad + 9},${oy} L${b.w - pad + 4},${oy + 3}`} strokeOpacity="0.65" />
          <text
            x={b.w - pad + 4}
            y={oy + 12}
            fill="currentColor"
            stroke="none"
            fontSize="10"
            fontStyle="italic"
            textAnchor="end"
          >
            x
          </text>
        </>
      )}
      {yVisible && (
        <>
          <line x1={ox} y1={b.h - pad + 6} x2={ox} y2={pad - 8} strokeOpacity="0.55" />
          <path d={`M${ox - 3},${pad - 4} L${ox},${pad - 9} L${ox + 3},${pad - 4}`} strokeOpacity="0.65" />
          <text
            x={ox + 7}
            y={pad - 1}
            fill="currentColor"
            stroke="none"
            fontSize="10"
            fontStyle="italic"
          >
            y
          </text>
        </>
      )}
      {showOrigin && xVisible && yVisible && (
        <text
          x={ox - 5}
          y={oy + 11}
          fill="currentColor"
          stroke="none"
          fontSize="9.5"
          fontStyle="italic"
          textAnchor="end"
        >
          O
        </text>
      )}
    </g>
  );
};

const MermaidInvTrigGraph: React.FC = () => {
  const bArcsin: PlotBounds = { xMin: -1.7, xMax: 1.7, yMin: -2.1, yMax: 2.1, w: 164, h: 112, pad: 14 };
  const bArccos: PlotBounds = { xMin: -1.7, xMax: 1.7, yMin: -0.5, yMax: 3.7, w: 164, h: 112, pad: 14 };
  const bArctan: PlotBounds = { xMin: -4.2, xMax: 4.2, yMin: -2.1, yMax: 2.1, w: 164, h: 112, pad: 14 };
  const bArccot: PlotBounds = { xMin: -4.2, xMax: 4.2, yMin: -0.5, yMax: 3.7, w: 164, h: 112, pad: 14 };

  const mSin = makeMapper(bArcsin);
  const mCos = makeMapper(bArccos);
  const mTan = makeMapper(bArctan);
  const mCot = makeMapper(bArccot);

  const pArcsin = samplePath((x) => Math.asin(x), -1, 1, bArcsin, 80);
  const pArccos = samplePath((x) => Math.acos(x), -1, 1, bArccos, 80);
  const pArctan = samplePath((x) => Math.atan(x), -4.2, 4.2, bArctan, 100);
  const pArccot = samplePath((x) => Math.PI / 2 - Math.atan(x), -4.2, 4.2, bArccot, 100);

  return (
    <div className="space-y-3">
      {/* Mermaid Tail Mother Diagram */}
      <svg
        viewBox="0 0 340 122"
        className="mx-auto block w-full max-w-[360px]"
        role="img"
        aria-label="江澜喻人鱼之尾反三角函数速记母图"
      >
        {/* Center spine */}
        <line x1="170" y1="14" x2="170" y2="108" stroke="currentColor" strokeOpacity="0.16" strokeDasharray="3 3" />

        {/* Left black/emerald half: arcsin (waist) + arctan (tail) */}
        <path
          d="M158,24 C156,42 148,54 136,64"
          fill="none"
          className="text-emerald-700 dark:text-emerald-400"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M136,64 C126,76 112,86 92,90 C118,92 142,88 158,82"
          fill="none"
          className="text-emerald-700 dark:text-emerald-400"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Right crimson half: arccos (waist) + arccot (tail) */}
        <path
          d="M182,24 C184,42 192,54 204,64"
          fill="none"
          className="text-rose-600 dark:text-rose-400"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M204,64 C214,76 228,86 248,90 C222,92 198,88 182,82"
          fill="none"
          className="text-rose-600 dark:text-rose-400"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Bottom tail notch */}
        <path d="M158,82 Q170,74 182,82" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />

        {/* Annotations */}
        <g fontSize="10.5" fontWeight="600">
          <text x="148" y="25" textAnchor="end" className="fill-emerald-700 dark:fill-emerald-400">
            arcsin x
          </text>
          <text x="148" y="38" textAnchor="end" fontSize="9" className="fill-[var(--text-muted)]" fontWeight="400">
            收腰 [-1, 1] · 闭
          </text>

          <text x="192" y="25" textAnchor="start" className="fill-rose-600 dark:fill-rose-400">
            arccos x
          </text>
          <text x="192" y="38" textAnchor="start" fontSize="9" className="fill-[var(--text-muted)]" fontWeight="400">
            收腰 [-1, 1] · 闭
          </text>

          <text x="86" y="87" textAnchor="end" className="fill-emerald-700 dark:fill-emerald-400">
            arctan x
          </text>
          <text x="86" y="100" textAnchor="end" fontSize="9" className="fill-[var(--text-muted)]" fontWeight="400">
            张尾 (-∞,+∞) · 开
          </text>

          <text x="254" y="87" textAnchor="start" className="fill-rose-600 dark:fill-rose-400">
            arccot x
          </text>
          <text x="254" y="100" textAnchor="start" fontSize="9" className="fill-[var(--text-muted)]" fontWeight="400">
            张尾 (-∞,+∞) · 开
          </text>
        </g>

        {/* Left vs Right rule pills */}
        <text x="80" y="56" textAnchor="middle" fontSize="9.5" fontWeight="600" className="fill-emerald-700 dark:fill-emerald-300">
          均穿过 0
        </text>
        <text x="260" y="56" textAnchor="middle" fontSize="9.5" fontWeight="600" className="fill-rose-600 dark:fill-rose-300">
          C 开头穿 π/2
        </text>
        <text x="170" y="114" textAnchor="middle" fontSize="9.5" className="fill-[var(--text-muted)]">
          人鱼之尾：每格五线谱 = π/2（上腰触线闭区间，下尾渐近开区间）
        </text>
      </svg>

      {/* 2x2 Exact Five-Line Staff Plots */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* arcsin x */}
        <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
          <svg viewBox="0 0 164 112" className="w-full" role="img" aria-label="y = arcsin x 图像">
            <Axes b={bArcsin} showOrigin={false} />
            <line x1="14" y1={mSin.my(Math.PI / 2)} x2="150" y2={mSin.my(Math.PI / 2)} stroke="currentColor" strokeOpacity="0.22" strokeDasharray="3 3" />
            <line x1="14" y1={mSin.my(-Math.PI / 2)} x2="150" y2={mSin.my(-Math.PI / 2)} stroke="currentColor" strokeOpacity="0.22" strokeDasharray="3 3" />
            <path d={pArcsin} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx={mSin.mx(1)} cy={mSin.my(Math.PI / 2)} r="2.8" className="fill-emerald-700 dark:fill-emerald-400" />
            <circle cx={mSin.mx(-1)} cy={mSin.my(-Math.PI / 2)} r="2.8" className="fill-emerald-700 dark:fill-emerald-400" />
            <text x={mSin.mx(0) - 5} y={mSin.my(Math.PI / 2) + 3} fontSize="8.5" textAnchor="end" className="fill-[var(--text-secondary)]">π/2</text>
            <text x={mSin.mx(0) + 4} y={mSin.my(-Math.PI / 2) + 3} fontSize="8.5" className="fill-[var(--text-secondary)]">-π/2</text>
            <text x={mSin.mx(1)} y={mSin.my(0) + 10} fontSize="8.5" textAnchor="middle" className="fill-[var(--text-muted)]">1</text>
            <text x={mSin.mx(-1)} y={mSin.my(0) - 4} fontSize="8.5" textAnchor="middle" className="fill-[var(--text-muted)]">-1</text>
          </svg>
          <div className="mt-0.5 text-center text-[11px] font-medium text-[var(--text-primary)]">
            y = arcsin x <span className="text-[var(--text-muted)]">[-π/2, π/2]</span>
          </div>
        </div>

        {/* arccos x */}
        <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
          <svg viewBox="0 0 164 112" className="w-full" role="img" aria-label="y = arccos x 图像">
            <Axes b={bArccos} showOrigin={false} />
            <line x1="14" y1={mCos.my(Math.PI)} x2="150" y2={mCos.my(Math.PI)} stroke="currentColor" strokeOpacity="0.22" strokeDasharray="3 3" />
            <line x1="14" y1={mCos.my(Math.PI / 2)} x2="150" y2={mCos.my(Math.PI / 2)} stroke="currentColor" strokeOpacity="0.14" strokeDasharray="2 3" />
            <path d={pArccos} fill="none" className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx={mCos.mx(-1)} cy={mCos.my(Math.PI)} r="2.8" className="fill-rose-600 dark:fill-rose-400" />
            <circle cx={mCos.mx(1)} cy={mCos.my(0)} r="2.8" className="fill-rose-600 dark:fill-rose-400" />
            <text x={mCos.mx(0) + 5} y={mCos.my(Math.PI) + 3} fontSize="8.5" className="fill-[var(--text-secondary)]">π</text>
            <text x={mCos.mx(0) + 5} y={mCos.my(Math.PI / 2) + 3} fontSize="8.5" className="fill-rose-600 dark:fill-rose-400">π/2</text>
            <text x={mCos.mx(1)} y={mCos.my(0) + 10} fontSize="8.5" textAnchor="middle" className="fill-[var(--text-muted)]">1</text>
            <text x={mCos.mx(-1)} y={mCos.my(0) + 10} fontSize="8.5" textAnchor="middle" className="fill-[var(--text-muted)]">-1</text>
          </svg>
          <div className="mt-0.5 text-center text-[11px] font-medium text-[var(--text-primary)]">
            y = arccos x <span className="text-[var(--text-muted)]">[0, π]</span>
          </div>
        </div>

        {/* arctan x */}
        <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
          <svg viewBox="0 0 164 112" className="w-full" role="img" aria-label="y = arctan x 图像">
            <Axes b={bArctan} showOrigin={false} />
            <line x1="14" y1={mTan.my(Math.PI / 2)} x2="150" y2={mTan.my(Math.PI / 2)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="3 3" />
            <line x1="14" y1={mTan.my(-Math.PI / 2)} x2="150" y2={mTan.my(-Math.PI / 2)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="3 3" />
            <path d={pArctan} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <text x={mTan.mx(0) - 5} y={mTan.my(Math.PI / 2) - 3} fontSize="8.5" textAnchor="end" className="fill-[var(--text-secondary)]">π/2</text>
            <text x={mTan.mx(0) + 5} y={mTan.my(-Math.PI / 2) + 9} fontSize="8.5" className="fill-[var(--text-secondary)]">-π/2</text>
          </svg>
          <div className="mt-0.5 text-center text-[11px] font-medium text-[var(--text-primary)]">
            y = arctan x <span className="text-[var(--text-muted)]">(-π/2, π/2)</span>
          </div>
        </div>

        {/* arccot x */}
        <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
          <svg viewBox="0 0 164 112" className="w-full" role="img" aria-label="y = arccot x 图像">
            <Axes b={bArccot} showOrigin={false} />
            <line x1="14" y1={mCot.my(Math.PI)} x2="150" y2={mCot.my(Math.PI)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="3 3" />
            <path d={pArccot} fill="none" className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <text x={mCot.mx(0) + 5} y={mCot.my(Math.PI) - 3} fontSize="8.5" className="fill-[var(--text-secondary)]">π</text>
            <text x={mCot.mx(0) + 5} y={mCot.my(Math.PI / 2) - 3} fontSize="8.5" className="fill-rose-600 dark:fill-rose-400">π/2</text>
          </svg>
          <div className="mt-0.5 text-center text-[11px] font-medium text-[var(--text-primary)]">
            y = arccot x <span className="text-[var(--text-muted)]">(0, π)</span>
          </div>
        </div>
      </div>
    </div>
  );
};

const TaylorFanGraph: React.FC = () => {
  // Visual fan diagram matching 江澜喻's 3-fan spacing method (extra right margin so all 5 curve labels fit cleanly)
  const bOdd: PlotBounds = { xMin: -0.08, xMax: 1.58, yMin: -0.08, yMax: 1.48, w: 340, h: 162, pad: 22 };
  const mOdd = makeMapper(bOdd);
  const pTan = samplePath((x) => x + 0.56 * x * x * x, 0, 0.88, bOdd, 60);
  const pAsin = samplePath((x) => x + 0.28 * x * x * x, 0, 0.94, bOdd, 60);
  const pX = samplePath((x) => x, 0, 0.98, bOdd, 20);
  const pSin = samplePath((x) => x - 0.28 * x * x * x, 0, 0.98, bOdd, 60);
  const pAtan = samplePath((x) => x - 0.56 * x * x * x, 0, 0.98, bOdd, 60);

  const bSmall: PlotBounds = { xMin: -0.1, xMax: 1.15, yMin: -0.1, yMax: 1.45, w: 164, h: 112, pad: 16 };
  const mS = makeMapper(bSmall);
  const pExp = samplePath((x) => x + 0.5 * x * x, 0, 0.88, bSmall, 50);
  const pMid = samplePath((x) => x, 0, 0.95, bSmall, 20);
  const pLn = samplePath((x) => x - 0.45 * x * x, 0, 0.95, bSmall, 50);

  const pRatUp = samplePath((x) => x + 0.65 * x * x, 0, 0.82, bSmall, 50);
  const pRatDn = samplePath((x) => x - 0.55 * x * x, 0, 0.95, bSmall, 50);

  return (
    <div className="space-y-2.5">
      {/* Main 5-curve odd fan: step = x^3 / 6 */}
      <div className="rounded-xl bg-[var(--bg-card)] p-2.5 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 340 162" className="w-full" role="img" aria-label="江澜喻奇函数泰勒五线扇形间隔图">
          <Axes b={bOdd} />
          <path d={pTan} fill="none" className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          <path d={pAsin} fill="none" className="text-rose-500/80 dark:text-rose-300/85" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          <path d={pX} fill="none" className="text-[var(--text-primary)]" stroke="currentColor" strokeWidth="1.6" strokeDasharray="4 3" />
          <path d={pSin} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          <path d={pAtan} fill="none" className="text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />

          {/* Labels on right */}
          <g fontSize="10.5" fontWeight="600">
            <text x={mOdd.mx(0.92)} y={mOdd.my(0.9 + 0.56 * 0.729) + 3} className="fill-rose-600 dark:fill-rose-400">
              tan x （+2格）
            </text>
            <text x={mOdd.mx(0.97)} y={mOdd.my(0.95 + 0.28 * 0.857) + 3} className="fill-rose-500 dark:fill-rose-300">
              arcsin x （+1格）
            </text>
            <text x={mOdd.mx(1.0)} y={mOdd.my(0.98) + 3} className="fill-[var(--text-primary)]">
              y = x （中轴）
            </text>
            <text x={mOdd.mx(1.0)} y={mOdd.my(0.98 - 0.28 * 0.941) + 4} className="fill-emerald-700 dark:fill-emerald-400">
              sin x （-1格）
            </text>
            <text x={mOdd.mx(1.0)} y={mOdd.my(0.98 - 0.56 * 0.941) + 4} className="fill-blue-600 dark:fill-blue-400">
              arctan x （-2格）
            </text>
          </g>

          <rect x="44" y="12" width="128" height="22" rx="11" className="fill-[var(--bg-subtle)]" />
          <text x="108" y="26.5" textAnchor="middle" fontSize="10" fontWeight="600" className="fill-[var(--text-primary)]">
            相邻每 1 格相差 x³/6
          </text>
        </svg>
      </div>

      {/* Two side-by-side 2nd-order fans */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
          <svg viewBox="0 0 164 112" className="w-full" role="img" aria-label="指对函数泰勒扇形图：每格差 x^2/2">
            <Axes b={bSmall} showOrigin={false} />
            <path d={pExp} fill="none" className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="2" />
            <path d={pMid} fill="none" className="text-[var(--text-primary)]" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" />
            <path d={pLn} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2" />
            <text x={mS.mx(0.62)} y={mS.my(1.22)} fontSize="9.5" fontWeight="600" className="fill-rose-600 dark:fill-rose-400">eˣ - 1</text>
            <text x={mS.mx(0.97)} y={mS.my(0.94)} fontSize="9.5" className="fill-[var(--text-secondary)]">x</text>
            <text x={mS.mx(0.66)} y={mS.my(0.32)} fontSize="9.5" fontWeight="600" className="fill-emerald-700 dark:fill-emerald-400">ln(1+x)</text>
          </svg>
          <div className="text-center text-[11px] text-[var(--text-secondary)]">
            每格差 <span className="font-semibold text-[var(--text-primary)]">x²/2</span>
          </div>
        </div>

        <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
          <svg viewBox="0 0 164 112" className="w-full" role="img" aria-label="分式函数泰勒扇形图：每格差 x^2">
            <Axes b={bSmall} showOrigin={false} />
            <path d={pRatUp} fill="none" className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="2" />
            <path d={pMid} fill="none" className="text-[var(--text-primary)]" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" />
            <path d={pRatDn} fill="none" className="text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2" />
            <text x={mS.mx(0.55)} y={mS.my(1.24)} fontSize="9.5" fontWeight="600" className="fill-rose-600 dark:fill-rose-400">x/(1-x)</text>
            <text x={mS.mx(0.97)} y={mS.my(0.94)} fontSize="9.5" className="fill-[var(--text-secondary)]">x</text>
            <text x={mS.mx(0.62)} y={mS.my(0.28)} fontSize="9.5" fontWeight="600" className="fill-blue-600 dark:fill-blue-400">x/(1+x)</text>
          </svg>
          <div className="text-center text-[11px] text-[var(--text-secondary)]">
            每格差 <span className="font-semibold text-[var(--text-primary)]">x²</span>（除 x 即展开）
          </div>
        </div>
      </div>
    </div>
  );
};

const ExpLogPairGraph: React.FC = () => {
  const b: PlotBounds = { xMin: -2.8, xMax: 4.2, yMin: -2.6, yMax: 4.2, w: 320, h: 170, pad: 20 };
  const { mx, my } = makeMapper(b);
  const pExp = samplePath((x) => Math.exp(x), -2.8, 1.45, b, 100);
  const pLn = samplePath((x) => Math.log(x), 0.08, 4.2, b, 100);
  const pSym = samplePath((x) => x, -2.5, 4.0, b, 10);

  return (
    <svg viewBox="0 0 320 170" className="mx-auto block w-full max-w-[340px]" role="img" aria-label="y=e^x 与 y=ln x 对称图像">
      <Axes b={b} />
      <path d={pSym} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeDasharray="4 4" />
      <path d={pExp} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <path d={pLn} fill="none" className="text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx={mx(0)} cy={my(1)} r="3" className="fill-emerald-700 dark:fill-emerald-400" />
      <circle cx={mx(1)} cy={my(0)} r="3" className="fill-blue-600 dark:fill-blue-400" />
      <text x={mx(0) - 6} y={my(1) - 4} fontSize="9.5" textAnchor="end" className="fill-emerald-700 dark:fill-emerald-400">(0,1)</text>
      <text x={mx(1) + 2} y={my(0) + 12} fontSize="9.5" className="fill-blue-600 dark:fill-blue-400">(1,0)</text>
      <text x={mx(1.55)} y={my(3.5)} fontSize="11" fontWeight="600" className="fill-emerald-700 dark:fill-emerald-400">y = eˣ</text>
      <text x={mx(3.1)} y={my(1.55)} fontSize="11" fontWeight="600" className="fill-blue-600 dark:fill-blue-400">y = ln x</text>
      <text x={mx(3.4)} y={my(3.65)} fontSize="9.5" className="fill-[var(--text-muted)]">y = x</text>
    </svg>
  );
};

const ExpInvXGraph: React.FC = () => {
  const b: PlotBounds = { xMin: -4.2, xMax: 4.2, yMin: -0.6, yMax: 4.8, w: 320, h: 164, pad: 20 };
  const { mx, my } = makeMapper(b);
  const pLeft = samplePath((x) => Math.exp(1 / x), -4.2, -0.02, b, 100);
  const pRight = samplePath((x) => Math.exp(1 / x), 0.62, 4.2, b, 100);

  return (
    <svg viewBox="0 0 320 164" className="mx-auto block w-full max-w-[340px]" role="img" aria-label="y = e^(1/x) 图像">
      <Axes b={b} />
      <line x1="20" y1={my(1)} x2="300" y2={my(1)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="4 4" />
      <path d={pLeft} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <path d={pRight} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx={mx(0)} cy={my(0)} r="3.4" className="fill-[var(--bg-subtle)] text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.8" />
      <text x={mx(-4.0)} y={my(1) - 5} fontSize="9.5" className="fill-[var(--text-muted)]">水平渐近线 y = 1</text>
      <text x={mx(0.95)} y={my(4.1)} fontSize="10" fontWeight="600" className="fill-rose-600 dark:fill-rose-400">x→0⁺ 冲 +∞</text>
      <text x={mx(-0.35)} y={my(1.65)} fontSize="10" fontWeight="600" textAnchor="end" className="fill-emerald-700 dark:fill-emerald-400">x→0⁻ 趋 0</text>
    </svg>
  );
};

const ArctanInvXGraph: React.FC = () => {
  const b: PlotBounds = { xMin: -4.2, xMax: 4.2, yMin: -2.2, yMax: 2.2, w: 320, h: 164, pad: 20 };
  const { mx, my } = makeMapper(b);
  const pLeft = samplePath((x) => Math.atan(1 / x), -4.2, -0.02, b, 100);
  const pRight = samplePath((x) => Math.atan(1 / x), 0.02, 4.2, b, 100);

  return (
    <svg viewBox="0 0 320 164" className="mx-auto block w-full max-w-[340px]" role="img" aria-label="y = arctan(1/x) 图像">
      <Axes b={b} />
      <line x1="20" y1={my(Math.PI / 2)} x2="300" y2={my(Math.PI / 2)} stroke="currentColor" strokeOpacity="0.22" strokeDasharray="4 4" />
      <line x1="20" y1={my(-Math.PI / 2)} x2="300" y2={my(-Math.PI / 2)} stroke="currentColor" strokeOpacity="0.22" strokeDasharray="4 4" />
      <path d={pLeft} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <path d={pRight} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx={mx(0)} cy={my(Math.PI / 2)} r="3.4" className="fill-[var(--bg-subtle)] text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.8" />
      <circle cx={mx(0)} cy={my(-Math.PI / 2)} r="3.4" className="fill-[var(--bg-subtle)] text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.8" />
      <text x={mx(0) + 8} y={my(Math.PI / 2) - 4} fontSize="10" fontWeight="600" className="fill-emerald-700 dark:fill-emerald-400">
        x→0⁺ 趋 +π/2
      </text>
      <text x={mx(0) - 8} y={my(-Math.PI / 2) + 12} fontSize="10" fontWeight="600" textAnchor="end" className="fill-rose-600 dark:fill-rose-400">
        x→0⁻ 趋 -π/2
      </text>
    </svg>
  );
};

const SgnAndAbsGraph: React.FC = () => {
  const b: PlotBounds = { xMin: -3.6, xMax: 3.6, yMin: -1.8, yMax: 1.8, w: 320, h: 146, pad: 20 };
  const { mx, my } = makeMapper(b);

  return (
    <svg viewBox="0 0 320 146" className="mx-auto block w-full max-w-[340px]" role="img" aria-label="符号函数 y = sgn(x) 图像">
      <Axes b={b} />
      <line x1={mx(0)} y1={my(1)} x2={mx(3.4)} y2={my(1)} className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <line x1={mx(-3.4)} y1={my(-1)} x2={mx(0)} y2={my(-1)} className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx={mx(0)} cy={my(1)} r="3.4" className="fill-[var(--bg-subtle)] text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.8" />
      <circle cx={mx(0)} cy={my(-1)} r="3.4" className="fill-[var(--bg-subtle)] text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.8" />
      <circle cx={mx(0)} cy={my(0)} r="3.4" className="fill-rose-600 dark:fill-rose-400" />
      <text x={mx(1.7)} y={my(1) - 7} fontSize="10" fontWeight="600" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-400">y = 1（x &gt; 0）</text>
      <text x={mx(-1.7)} y={my(-1) + 14} fontSize="10" fontWeight="600" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-400">y = -1（x &lt; 0）</text>
      <text x={mx(0) + 10} y={my(0) + 13} fontSize="9.5" className="fill-rose-600 dark:fill-rose-400">sgn(0) = 0</text>
    </svg>
  );
};

const SinInvOscillationGraph: React.FC = () => {
  const b: PlotBounds = { xMin: -1.4, xMax: 1.4, yMin: -1.45, yMax: 1.45, w: 164, h: 122, pad: 15 };
  const { mx, my } = makeMapper(b);
  const pOscL = samplePath((x) => Math.sin(1 / x), -1.35, -0.045, b, 240);
  const pOscR = samplePath((x) => Math.sin(1 / x), 0.045, 1.35, b, 240);
  const pDampL = samplePath((x) => x * Math.sin(1 / x), -1.35, -0.02, b, 220);
  const pDampR = samplePath((x) => x * Math.sin(1 / x), 0.02, 1.35, b, 220);

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 122" className="w-full" role="img" aria-label="y = sin(1/x) 振荡间断点图像">
          <Axes b={b} showOrigin={false} />
          <line x1="15" y1={my(1)} x2="149" y2={my(1)} stroke="currentColor" strokeOpacity="0.22" strokeDasharray="3 3" />
          <line x1="15" y1={my(-1)} x2="149" y2={my(-1)} stroke="currentColor" strokeOpacity="0.22" strokeDasharray="3 3" />
          <path d={pOscL} fill="none" className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="1.4" />
          <path d={pOscR} fill="none" className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="1.4" />
          <text x="19" y={my(1) - 3} fontSize="8.5" className="fill-[var(--text-muted)]">1</text>
          <text x="19" y={my(-1) + 9} fontSize="8.5" className="fill-[var(--text-muted)]">-1</text>
        </svg>
        <div className="text-center text-[11px] font-medium text-[var(--text-primary)]">
          sin(1/x) <span className="text-rose-600 dark:text-rose-400">振荡发散</span>
        </div>
      </div>

      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 122" className="w-full" role="img" aria-label="y = x sin(1/x) 夹逼收敛于 0 图像">
          <Axes b={b} showOrigin={false} />
          <line x1={mx(-1.3)} y1={my(-1.3)} x2={mx(1.3)} y2={my(1.3)} stroke="currentColor" strokeOpacity="0.28" strokeDasharray="3 3" />
          <line x1={mx(-1.3)} y1={my(1.3)} x2={mx(1.3)} y2={my(-1.3)} stroke="currentColor" strokeOpacity="0.28" strokeDasharray="3 3" />
          <path d={pDampL} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.5" />
          <path d={pDampR} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.5" />
          <circle cx={mx(0)} cy={my(0)} r="3" className="fill-[var(--bg-card)] text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        <div className="text-center text-[11px] font-medium text-[var(--text-primary)]">
          x·sin(1/x) <span className="text-emerald-700 dark:text-emerald-400">极限 = 0</span>
        </div>
      </div>
    </div>
  );
};

const PowerCuspFamilyGraph: React.FC = () => {
  const bLens: PlotBounds = { xMin: -0.35, xMax: 1.55, yMin: -0.25, yMax: 1.55, w: 164, h: 126, pad: 16 };
  const mL = makeMapper(bLens);
  const pSq = samplePath((x) => x * x, 0, 1.24, bLens, 60);
  const pSqrt = samplePath((x) => Math.sqrt(x), 0, 1.45, bLens, 60);
  const lensFill = (() => {
    const pts: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const x = i / 40;
      pts.push(`${i === 0 ? 'M' : 'L'}${mL.mx(x).toFixed(1)},${mL.my(Math.sqrt(x)).toFixed(1)}`);
    }
    for (let i = 40; i >= 0; i--) {
      const x = i / 40;
      pts.push(`L${mL.mx(x).toFixed(1)},${mL.my(x * x).toFixed(1)}`);
    }
    return pts.join(' ') + ' Z';
  })();

  const bCusp: PlotBounds = { xMin: -1.8, xMax: 1.8, yMin: -0.35, yMax: 1.9, w: 164, h: 126, pad: 16 };
  const mC = makeMapper(bCusp);
  const pAbs = samplePath((x) => Math.abs(x), -1.65, 1.65, bCusp, 60);
  const pCusp = samplePath((x) => Math.cbrt(x * x), -1.7, 1.7, bCusp, 100);

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 126" className="w-full" role="img" aria-label="y = √x 与 y = x² 围成经典面积图">
          <Axes b={bLens} />
          <path d={lensFill} className="fill-emerald-600/18 dark:fill-emerald-400/20" />
          <path d={pSqrt} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.1" />
          <path d={pSq} fill="none" className="text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2.1" />
          <circle cx={mL.mx(1)} cy={mL.my(1)} r="2.8" className="fill-[var(--text-primary)]" />
          <text x={mL.mx(1) + 5} y={mL.my(1) + 2} fontSize="8.5" className="fill-[var(--text-secondary)]">(1,1)</text>
          <text x={mL.mx(0.45)} y={mL.my(0.88)} fontSize="9" fontWeight="600" className="fill-emerald-700 dark:fill-emerald-400">√x</text>
          <text x={mL.mx(0.85)} y={mL.my(0.32)} fontSize="9" fontWeight="600" className="fill-blue-600 dark:fill-blue-400">x²</text>
        </svg>
        <div className="text-center text-[11px] text-[var(--text-secondary)]">
          经典叶形面积 <span className="font-semibold text-[var(--text-primary)]">S = 1/3</span>
        </div>
      </div>

      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 126" className="w-full" role="img" aria-label="y = |x| 与 y = x^(2/3) 尖点不可导图像">
          <Axes b={bCusp} />
          <path d={pAbs} fill="none" className="text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2" />
          <path d={pCusp} fill="none" className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="2" />
          <circle cx={mC.mx(0)} cy={mC.my(0)} r="3" className="fill-rose-600 dark:fill-rose-400" />
          <text x={mC.mx(1.15)} y={mC.my(1.55)} fontSize="9" fontWeight="600" className="fill-blue-600 dark:fill-blue-400">|x|</text>
          <text x={mC.mx(1.25)} y={mC.my(0.82)} fontSize="9" fontWeight="600" className="fill-rose-600 dark:fill-rose-400">x^(2/3)</text>
        </svg>
        <div className="text-center text-[11px] text-[var(--text-secondary)]">
          x = 0 <span className="font-semibold text-rose-600 dark:text-rose-400">连续但不可导</span>
        </div>
      </div>
    </div>
  );
};

const XExpAndLnxOverXGraph: React.FC = () => {
  const b1: PlotBounds = { xMin: -1.1, xMax: 4.5, yMin: -0.75, yMax: 0.65, w: 164, h: 126, pad: 15 };
  const m1 = makeMapper(b1);
  const p1 = samplePath((x) => x * Math.exp(-x), -0.5, 4.4, b1, 100);

  const b2: PlotBounds = { xMin: -0.4, xMax: 7.5, yMin: -0.9, yMax: 0.65, w: 164, h: 126, pad: 15 };
  const m2 = makeMapper(b2);
  const p2 = samplePath((x) => Math.log(x) / x, 0.56, 7.4, b2, 100);

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 126" className="w-full" role="img" aria-label="y = x e^(-x) 极值与拐点图像">
          <Axes b={b1} showOrigin={false} />
          <path d={p1} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.1" />
          <circle cx={m1.mx(1)} cy={m1.my(1 / Math.E)} r="2.8" className="fill-rose-600 dark:fill-rose-400" />
          <circle cx={m1.mx(2)} cy={m1.my(2 / (Math.E * Math.E))} r="2.5" className="fill-blue-600 dark:fill-blue-400" />
          <text x={m1.mx(1)} y={m1.my(1 / Math.E) - 6} fontSize="8.5" textAnchor="middle" className="fill-rose-600 dark:fill-rose-400">极大(1, 1/e)</text>
          <text x={m1.mx(2.25)} y={m1.my(2 / (Math.E * Math.E)) - 5} fontSize="8" className="fill-blue-600 dark:fill-blue-400">拐点 x=2</text>
        </svg>
        <div className="text-center text-[11px] font-medium text-[var(--text-primary)]">
          y = x·e⁻ˣ <span className="text-[var(--text-muted)]">渐近 y=0</span>
        </div>
      </div>

      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 126" className="w-full" role="img" aria-label="y = (ln x)/x 极值与拐点图像">
          <Axes b={b2} showOrigin={false} />
          <path d={p2} fill="none" className="text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2.1" />
          <circle cx={m2.mx(Math.E)} cy={m2.my(1 / Math.E)} r="2.8" className="fill-rose-600 dark:fill-rose-400" />
          <circle cx={m2.mx(1)} cy={m2.my(0)} r="2.2" className="fill-[var(--text-secondary)]" />
          <text x={m2.mx(Math.E) + 4} y={m2.my(1 / Math.E) - 6} fontSize="8.5" textAnchor="middle" className="fill-rose-600 dark:fill-rose-400">极大(e, 1/e)</text>
          <text x={m2.mx(1) + 5} y={m2.my(0) + 10} fontSize="8.5" className="fill-[var(--text-muted)]">1</text>
        </svg>
        <div className="text-center text-[11px] font-medium text-[var(--text-primary)]">
          y = (ln x)/x <span className="text-[var(--text-muted)]">单峰 x=e</span>
        </div>
      </div>
    </div>
  );
};

const PolarCirclesGraph: React.FC = () => {
  const b1: PlotBounds = { xMin: -0.7, xMax: 2.5, yMin: -1.45, yMax: 1.45, w: 164, h: 126, pad: 15 };
  const m1 = makeMapper(b1);
  const c1 = sampleParamPath((t) => 1 + Math.cos(t), (t) => Math.sin(t), 0, Math.PI * 2, b1, 80, true);

  const b2: PlotBounds = { xMin: -1.5, xMax: 1.5, yMin: -0.5, yMax: 2.4, w: 164, h: 126, pad: 15 };
  const m2 = makeMapper(b2);
  const c2 = sampleParamPath((t) => Math.cos(t), (t) => 1 + Math.sin(t), 0, Math.PI * 2, b2, 80, true);

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 126" className="w-full" role="img" aria-label="右偏心圆 x²+y²≤2ax 极坐标定限图">
          <Axes b={b1} showOrigin={false} />
          <path d={c1} className="fill-emerald-600/15 dark:fill-emerald-400/18 text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2" />
          <line x1={m1.mx(0)} y1={m1.my(0)} x2={m1.mx(1.5)} y2={m1.my(0.866)} className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2" />
          <text x={m1.mx(1)} y={m1.my(0) + 11} fontSize="8.5" textAnchor="middle" className="fill-[var(--text-secondary)]">a</text>
          <text x={m1.mx(2.05)} y={m1.my(0) + 11} fontSize="8.5" className="fill-[var(--text-secondary)]">2a</text>
          <text x={m1.mx(1.35)} y={m1.my(1.12)} fontSize="8.5" fontWeight="600" className="fill-rose-600 dark:fill-rose-400">r=2a cosθ</text>
        </svg>
        <div className="text-center text-[11px] text-[var(--text-secondary)]">
          右半面 <span className="font-semibold text-[var(--text-primary)]">θ∈[-π/2, π/2]</span>
        </div>
      </div>

      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 126" className="w-full" role="img" aria-label="上偏心圆 x²+y²≤2ay 极坐标定限图">
          <Axes b={b2} showOrigin={false} />
          <path d={c2} className="fill-blue-600/15 dark:fill-blue-400/18 text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2" />
          <line x1={m2.mx(0)} y1={m2.my(0)} x2={m2.mx(0.866)} y2={m2.my(1.5)} className="text-rose-600 dark:text-rose-400" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2" />
          <text x={m2.mx(0) - 8} y={m2.my(1) + 3} fontSize="8.5" textAnchor="end" className="fill-[var(--text-secondary)]">a</text>
          <text x={m2.mx(0) - 8} y={m2.my(2) + 3} fontSize="8.5" textAnchor="end" className="fill-[var(--text-secondary)]">2a</text>
          <text x={m2.mx(0.55)} y={m2.my(2.08)} fontSize="8.5" fontWeight="600" className="fill-rose-600 dark:fill-rose-400">r=2a sinθ</text>
        </svg>
        <div className="text-center text-[11px] text-[var(--text-secondary)]">
          上半面 <span className="font-semibold text-[var(--text-primary)]">θ∈[0, π]</span>
        </div>
      </div>
    </div>
  );
};

const TanAndReciprocalGraph: React.FC = () => {
  const b1: PlotBounds = { xMin: -2.4, xMax: 2.4, yMin: -3.2, yMax: 3.2, w: 164, h: 124, pad: 15 };
  const m1 = makeMapper(b1);
  const pTanMid = samplePath((x) => Math.tan(x), -1.28, 1.28, b1, 80);

  const b2: PlotBounds = { xMin: -3.5, xMax: 3.5, yMin: -3.5, yMax: 3.5, w: 164, h: 124, pad: 15 };
  const pRecL = samplePath((x) => 1 / x, -3.4, -0.32, b2, 60);
  const pRecR = samplePath((x) => 1 / x, 0.32, 3.4, b2, 60);

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 124" className="w-full" role="img" aria-label="y = tan x 图像">
          <Axes b={b1} showOrigin={false} />
          <line x1={m1.mx(Math.PI / 2)} y1="15" x2={m1.mx(Math.PI / 2)} y2="109" stroke="currentColor" strokeOpacity="0.3" strokeDasharray="3 3" />
          <line x1={m1.mx(-Math.PI / 2)} y1="15" x2={m1.mx(-Math.PI / 2)} y2="109" stroke="currentColor" strokeOpacity="0.3" strokeDasharray="3 3" />
          <path d={pTanMid} fill="none" className="text-emerald-700 dark:text-emerald-400" stroke="currentColor" strokeWidth="2.1" />
          <text x={m1.mx(Math.PI / 2) + 3} y={m1.my(0) + 10} fontSize="8.5" className="fill-[var(--text-secondary)]">π/2</text>
          <text x={m1.mx(-Math.PI / 2) - 3} y={m1.my(0) + 10} fontSize="8.5" textAnchor="end" className="fill-[var(--text-secondary)]">-π/2</text>
        </svg>
        <div className="text-center text-[11px] font-medium text-[var(--text-primary)]">
          y = tan x <span className="text-[var(--text-muted)]">铅直 ±π/2</span>
        </div>
      </div>

      <div className="rounded-xl bg-[var(--bg-card)] p-2 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 164 124" className="w-full" role="img" aria-label="y = 1/x 双曲线图像">
          <Axes b={b2} showOrigin={false} />
          <path d={pRecL} fill="none" className="text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2.1" />
          <path d={pRecR} fill="none" className="text-blue-600 dark:text-blue-400" stroke="currentColor" strokeWidth="2.1" />
        </svg>
        <div className="text-center text-[11px] font-medium text-[var(--text-primary)]">
          y = 1/x <span className="text-[var(--text-muted)]">奇函数双曲线</span>
        </div>
      </div>
    </div>
  );
};

const TabularIntegrationDiagram: React.FC = () => (
  <svg
    viewBox="0 0 340 132"
    className="mx-auto block w-full max-w-[360px]"
    role="img"
    aria-label="江澜喻表格积分法示意图：∫x²eˣdx"
  >
    {/* Row headers */}
    <text x="16" y="34" fontSize="11" fontWeight="600" className="fill-[var(--text-primary)]">大哥求导：</text>
    <text x="16" y="92" fontSize="11" fontWeight="600" className="fill-[var(--text-secondary)]">小弟积分：</text>

    {/* Top row: x^2, 2x, 2, 0 */}
    {[
      { x: 100, label: 'x²' },
      { x: 170, label: '2x' },
      { x: 240, label: '2' },
      { x: 306, label: '0' },
    ].map((item, idx) => (
      <g key={item.label}>
        <rect x={item.x - 20} y="16" width="40" height="26" rx="8" className="fill-[var(--bg-card)] stroke-[var(--border-strong)]" strokeWidth="1" />
        <text
          x={item.x}
          y="33"
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          className={idx === 3 ? 'fill-[var(--text-muted)]' : 'fill-[var(--text-primary)]'}
        >
          {item.label}
        </text>
      </g>
    ))}

    {/* Bottom row: e^x, e^x, e^x, e^x */}
    {[100, 170, 240, 306].map((x, idx) => (
      <g key={x}>
        <rect x={x - 20} y="74" width="40" height="26" rx="8" className="fill-[var(--bg-card)] stroke-[var(--border-strong)]" strokeWidth="1" />
        <text
          x={x}
          y="91"
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          className={idx === 0 ? 'fill-[var(--text-muted)]' : 'fill-emerald-700 dark:fill-emerald-400'}
        >
          eˣ
        </text>
      </g>
    ))}

    {/* Diagonal arrows (+, -, +) */}
    {[
      { x1: 112, x2: 158, sign: '+', color: 'text-emerald-700 dark:text-emerald-400' },
      { x1: 182, x2: 228, sign: '−', color: 'text-rose-600 dark:text-rose-400' },
      { x1: 252, x2: 294, sign: '+', color: 'text-emerald-700 dark:text-emerald-400' },
    ].map((a) => (
      <g key={a.x1} className={a.color}>
        <line x1={a.x1} y1="44" x2={a.x2} y2="71" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <polygon points={`${a.x2},${72} ${a.x2 - 6},${69} ${a.x2 - 2},${64}`} fill="currentColor" />
        <text x={(a.x1 + a.x2) / 2 + 8} y="59" fontSize="11" fontWeight="700" fill="currentColor">
          {a.sign}
        </text>
      </g>
    ))}

    <text x="170" y="122" textAnchor="middle" fontSize="10.5" fontWeight="600" className="fill-[var(--text-primary)]">
      斜乘正负交替 ⇒ (x² − 2x + 2)eˣ + C
    </text>
  </svg>
);

const TrigHexagonDiagram: React.FC = () => {
  // Regular hexagon centered at (170, 106), radius R = 60
  const cx = 170;
  const cy = 106;
  const R = 60;
  const dx = R * 0.5;
  const dy = R * 0.866;
  const pts = {
    sin: { x: cx - dx, y: cy - dy }, // top-left
    cos: { x: cx + dx, y: cy - dy }, // top-right
    cot: { x: cx + R, y: cy },       // mid-right
    csc: { x: cx + dx, y: cy + dy }, // bottom-right
    sec: { x: cx - dx, y: cy + dy }, // bottom-left
    tan: { x: cx - R, y: cy },       // mid-left
    one: { x: cx, y: cy },           // center 1
  };
  const hexPoly = `${pts.sin.x},${pts.sin.y} ${pts.cos.x},${pts.cos.y} ${pts.cot.x},${pts.cot.y} ${pts.csc.x},${pts.csc.y} ${pts.sec.x},${pts.sec.y} ${pts.tan.x},${pts.tan.y}`;

  return (
    <svg
      viewBox="0 0 340 206"
      className="mx-auto block w-full max-w-[360px]"
      role="img"
      aria-label="三角函数六边形战士记忆图：对角互为倒数，三倒三角上两角平方和等于下角平方"
    >
      {/* Top corner group anchors (plenty of clearance above sin x / cos x) */}
      <text x="14" y="18" fontSize="9.5" fontWeight="600" className="fill-emerald-700 dark:fill-emerald-300">
        左侧：正系（无 c）
      </text>
      <text x="326" y="18" textAnchor="end" fontSize="9.5" fontWeight="600" className="fill-rose-600 dark:fill-rose-300">
        右侧：余系（c 开头）
      </text>

      {/* 3 shaded downward-pointing triangles: 上两角平方和 = 下角平方 */}
      <polygon
        points={`${pts.sin.x},${pts.sin.y} ${pts.cos.x},${pts.cos.y} ${pts.one.x},${pts.one.y}`}
        className="fill-emerald-600/14 dark:fill-emerald-400/18"
      />
      <polygon
        points={`${pts.tan.x},${pts.tan.y} ${pts.one.x},${pts.one.y} ${pts.sec.x},${pts.sec.y}`}
        className="fill-blue-600/12 dark:fill-blue-400/16"
      />
      <polygon
        points={`${pts.one.x},${pts.one.y} ${pts.cot.x},${pts.cot.y} ${pts.csc.x},${pts.csc.y}`}
        className="fill-rose-600/12 dark:fill-rose-400/16"
      />

      {/* Diagonals through 1: 对角互为倒数 */}
      <g stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="3 3">
        <line x1={pts.sin.x} y1={pts.sin.y} x2={pts.csc.x} y2={pts.csc.y} />
        <line x1={pts.cos.x} y1={pts.cos.y} x2={pts.sec.x} y2={pts.sec.y} />
        <line x1={pts.tan.x} y1={pts.tan.y} x2={pts.cot.x} y2={pts.cot.y} />
      </g>

      {/* Outer hexagon outline */}
      <polygon
        points={hexPoly}
        fill="none"
        className="text-[var(--text-primary)]"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeOpacity="0.6"
        strokeLinejoin="round"
      />

      {/* Tiny downward arrows inside the 3 shaded triangles */}
      {[
        { x: cx, y: cy - dy * 0.42, cls: 'fill-emerald-700 dark:fill-emerald-300' },
        { x: cx - R * 0.5, y: cy + dy * 0.34, cls: 'fill-blue-600 dark:fill-blue-300' },
        { x: cx + R * 0.5, y: cy + dy * 0.34, cls: 'fill-rose-600 dark:fill-rose-300' },
      ].map((t, i) => (
        <text key={i} x={t.x} y={t.y} textAnchor="middle" fontSize="9.5" fontWeight="700" className={t.cls}>
          ↓²
        </text>
      ))}

      {/* Center node: 1 */}
      <circle cx={cx} cy={cy} r="13" className="fill-[var(--bg-card)] stroke-[var(--text-primary)]" strokeWidth="1.6" />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fontWeight="700" className="fill-[var(--text-primary)]">
        1
      </text>

      {/* Vertex dots */}
      {[pts.sin, pts.tan, pts.sec].map((p, i) => (
        <circle key={`l${i}`} cx={p.x} cy={p.y} r="3.4" className="fill-emerald-700 dark:fill-emerald-400" />
      ))}
      {[pts.cos, pts.cot, pts.csc].map((p, i) => (
        <circle key={`r${i}`} cx={p.x} cy={p.y} r="3.4" className="fill-rose-600 dark:fill-rose-400" />
      ))}

      {/* Vertex labels: Left = 无 c (emerald), Right = c 开头 (rose) */}
      <text x={pts.sin.x - 4} y={pts.sin.y - 9} textAnchor="end" fontSize="12.5" fontWeight="700" className="fill-emerald-700 dark:fill-emerald-400">
        sin x
      </text>
      <text x={pts.cos.x + 4} y={pts.cos.y - 9} textAnchor="start" fontSize="12.5" fontWeight="700" className="fill-rose-600 dark:fill-rose-400">
        cos x
      </text>
      <text x={pts.tan.x - 10} y={pts.tan.y + 4} textAnchor="end" fontSize="12.5" fontWeight="700" className="fill-emerald-700 dark:fill-emerald-400">
        tan x
      </text>
      <text x={pts.cot.x + 10} y={pts.cot.y + 4} textAnchor="start" fontSize="12.5" fontWeight="700" className="fill-rose-600 dark:fill-rose-400">
        cot x
      </text>
      <text x={pts.sec.x - 4} y={pts.sec.y + 18} textAnchor="end" fontSize="12.5" fontWeight="700" className="fill-emerald-700 dark:fill-emerald-400">
        sec x
      </text>
      <text x={pts.csc.x + 4} y={pts.csc.y + 18} textAnchor="start" fontSize="12.5" fontWeight="700" className="fill-rose-600 dark:fill-rose-400">
        csc x
      </text>

      <text x="170" y="198" textAnchor="middle" fontSize="9.5" className="fill-[var(--text-muted)]">
        虚线对角互为倒数 · 三个阴影倒三角：上两角²之和 = 下角²
      </text>
    </svg>
  );
};

export const MathFunctionGraph: React.FC<{ graphId: MathGraphId }> = ({ graphId }) => {
  switch (graphId) {
    case 'mermaid_invtrig':
      return <MermaidInvTrigGraph />;
    case 'taylor_fan':
      return <TaylorFanGraph />;
    case 'exp_log_pair':
      return <ExpLogPairGraph />;
    case 'exp_inv_x':
      return <ExpInvXGraph />;
    case 'arctan_inv_x':
      return <ArctanInvXGraph />;
    case 'sgn_and_abs':
      return <SgnAndAbsGraph />;
    case 'sin_inv_oscillation':
      return <SinInvOscillationGraph />;
    case 'power_cusp_family':
      return <PowerCuspFamilyGraph />;
    case 'x_exp_and_lnx_over_x':
      return <XExpAndLnxOverXGraph />;
    case 'polar_circles':
      return <PolarCirclesGraph />;
    case 'tan_and_reciprocal':
      return <TanAndReciprocalGraph />;
    case 'tabular_integration_diagram':
      return <TabularIntegrationDiagram />;
    case 'trig_hexagon':
      return <TrigHexagonDiagram />;
    default:
      return null;
  }
};

export default MathFunctionGraph;
