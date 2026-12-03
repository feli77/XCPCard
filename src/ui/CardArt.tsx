import type { ReactNode } from 'react';
import type { CardDefinition, CardTag } from '../content/types';

const INK = 'var(--rarity)';
const LIGHT = 'color-mix(in srgb, var(--rarity) 18%, #faf8f2)';
const DARK = 'color-mix(in srgb, var(--rarity) 65%, #302f2a)';

function dot(cx: number, cy: number, r = 2.6, fill = LIGHT, stroke = DARK) {
  return <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={1.3} />;
}

const ACE_ART: Record<string, () => ReactNode> = {
  // Rarity 5 signature poly waves
  fft: () => (
    <>
      <path d="M5 10h8l11 16h8M5 26h8L24 10h8" fill="none" stroke={DARK} strokeWidth={1.3} strokeDasharray="2 1.5" />
      <path d="M32 18c2.5-8 5.5-8 8 0s4.5 8 5 0" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
      <rect x={4} y={7} width={5} height={6} rx={1} fill={LIGHT} stroke={INK} strokeWidth={1.2} />
      <rect x={4} y={23} width={5} height={6} rx={1} fill={LIGHT} stroke={INK} strokeWidth={1.2} />
      {dot(24, 18, 2.8, INK, DARK)}
    </>
  ),
  ntt: () => (
    <>
      <path d="M6 10h9l12 16h9M6 26h9L27 10h9" fill="none" stroke={INK} strokeWidth={1.4} />
      <rect x={5} y={7} width={6} height={6} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      <rect x={5} y={23} width={6} height={6} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      <rect x={37} y={7} width={6} height={6} fill={INK} stroke={DARK} strokeWidth={1.3} />
      <rect x={37} y={23} width={6} height={6} fill={INK} stroke={DARK} strokeWidth={1.3} />
      <path d="M21 6h6v24h-6z" fill={LIGHT} opacity={0.55} />
      <path d="M21 15h6M21 21h6" stroke={DARK} strokeWidth={1.4} />
    </>
  ),

  // Rarity 6 Ace Totems
  'segment-tree-divide-conquer': () => (
    <>
      <rect x={6} y={26} width={36} height={4} rx={1} fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
      <path d="M10 26v3M18 26v3M26 26v3M34 26v3" stroke={DARK} strokeWidth={1} />
      <path d="M24 7L14 14M24 7l10 7M14 14l-5 7M14 14l5 7M34 14l-5 7M34 14l5 7" stroke={DARK} strokeWidth={1.3} />
      <rect x={17} y={5} width={14} height={4} rx={1} fill={INK} stroke={DARK} strokeWidth={1.1} />
      <rect x={9} y={12} width={10} height={4} rx={1} fill={LIGHT} stroke={INK} strokeWidth={1.2} />
      <rect x={29} y={12} width={10} height={4} rx={1} fill={INK} stroke={DARK} strokeWidth={1.1} />
      {dot(9, 21, 2.1, LIGHT, INK)}
      {dot(19, 21, 2.1, INK, DARK)}
      {dot(29, 21, 2.1, LIGHT, INK)}
      {dot(39, 21, 2.1, LIGHT, INK)}
    </>
  ),
  'tree-of-trees': () => (
    <>
      <path d="M24 10L12 24M24 10l12 14" stroke={DARK} strokeWidth={1.5} />
      {[
        [24, 10],
        [12, 24],
        [36, 24],
      ].map(([cx, cy], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r={6.8} fill={LIGHT} stroke={DARK} strokeWidth={1.4} />
          <path d={`M${cx} ${cy - 3}l-2.6 4.4M${cx} ${cy - 3}l2.6 4.4`} stroke={INK} strokeWidth={1.2} />
          <circle cx={cx} cy={cy - 3} r={1.3} fill={DARK} />
          <circle cx={cx - 2.6} cy={cy + 1.8} r={1.3} fill={INK} />
          <circle cx={cx + 2.6} cy={cy + 1.8} r={1.3} fill={INK} />
        </g>
      ))}
    </>
  ),
  'long-chain-decomposition': () => (
    <>
      <path d="M18 6v24" stroke={DARK} strokeWidth={2.4} strokeLinecap="round" />
      <path d="M18 11l10 4v5M18 19l-8 4M18 23l14 4" stroke={INK} strokeWidth={1.3} fill="none" />
      {[6, 12, 18, 24, 30].map(y => (
        <circle key={y} cx={18} cy={y} r={2.3} fill={INK} stroke={DARK} strokeWidth={1.2} />
      ))}
      {dot(28, 15, 2, LIGHT, INK)}
      {dot(28, 20, 2, LIGHT, INK)}
      {dot(10, 23, 2, LIGHT, INK)}
      {dot(32, 27, 2, LIGHT, INK)}
    </>
  ),
  'suffix-automaton': () => (
    <>
      <path d="M9 18h10M19 18l9-7M19 18l9 7M28 11h10M28 25l10-7" stroke={DARK} strokeWidth={1.3} fill="none" />
      <path d="M38 18c-3-12-21-13-29-3" fill="none" stroke={INK} strokeWidth={1.2} strokeDasharray="2.5 1.8" />
      {dot(9, 18, 2.8, LIGHT, DARK)}
      {dot(19, 18, 2.8, INK, DARK)}
      {dot(28, 11, 2.5, LIGHT, INK)}
      {dot(28, 25, 2.5, LIGHT, INK)}
      <circle cx={38} cy={18} r={4.2} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      <circle cx={38} cy={18} r={2.2} fill={INK} />
    </>
  ),
  cdq: () => (
    <>
      <line x1={24} y1={5} x2={24} y2={31} stroke={DARK} strokeWidth={1.4} strokeDasharray="2.5 2" />
      <rect x={6} y={8} width={14} height={20} rx={2} fill={LIGHT} stroke={INK} strokeWidth={1.3} />
      <rect x={28} y={8} width={14} height={20} rx={2} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      <path d="M13 13l18 4M13 21l18 2M13 25l18-5" stroke={INK} strokeWidth={1.4} />
      <path d="M29 14.5l3 2.5-3 2.2" fill="none" stroke={DARK} strokeWidth={1.3} strokeLinecap="round" />
    </>
  ),
  polynomial: () => (
    <>
      <path d="M6 27c5-2 9-16 14-16s7 10 12 10 6-9 10-13" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M12 29h6v-9h-6zM21 29h6V14h-6zM30 29h6V8h-6z" fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
      <path d="M30 8l8 4" stroke={DARK} strokeWidth={1.3} strokeDasharray="2 1.5" />
      {dot(30, 8, 2.1, INK, DARK)}
    </>
  ),
  'polynomial-inverse': () => (
    <>
      <rect x={7} y={9} width={12} height={18} rx={1.5} fill={LIGHT} stroke={INK} strokeWidth={1.4} />
      <rect x={29} y={9} width={12} height={18} rx={1.5} fill={INK} stroke={DARK} strokeWidth={1.4} />
      <path d="M10 15h6M10 21h6M32 15h6M32 21h6" stroke={DARK} strokeWidth={1.3} />
      <path d="M21 18h6" stroke={DARK} strokeWidth={1.6} />
      <circle cx={24} cy={18} r={2.2} fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
    </>
  ),
  'palindromic-tree': () => (
    <>
      <line x1={24} y1={5} x2={24} y2={31} stroke={INK} strokeWidth={1} strokeDasharray="2 2" />
      <path d="M16 11L9 20l5 8M32 11l7 9-5 8M16 11h16" stroke={DARK} strokeWidth={1.4} fill="none" />
      <path d="M14 28c6 3 14 3 20 0" fill="none" stroke={INK} strokeWidth={1.3} strokeDasharray="2 1.5" />
      {dot(16, 11, 2.7, LIGHT, DARK)}
      {dot(32, 11, 2.7, INK, DARK)}
      {dot(9, 20, 2.2, LIGHT, INK)}
      {dot(39, 20, 2.2, LIGHT, INK)}
      {dot(14, 28, 2.2, INK, DARK)}
      {dot(34, 28, 2.2, INK, DARK)}
    </>
  ),
  'polynomial-logarithm': () => (
    <>
      <path d="M7 29V7M7 29h34" stroke={DARK} strokeWidth={1.3} strokeLinecap="round" />
      <path d="M11 28c2-11 8-17 28-19" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <path d="M13 24l12-9M25 15l12-4" stroke={DARK} strokeWidth={1.1} strokeDasharray="2 1.5" />
      {dot(18, 17, 2.2, LIGHT, DARK)}
      {dot(30, 12, 2.2, INK, DARK)}
    </>
  ),
  'polynomial-exponential': () => (
    <>
      <path d="M7 29V7M7 29h34" stroke={DARK} strokeWidth={1.3} strokeLinecap="round" />
      <path d="M10 27c9-.5 16-2 22-8s5-9 6-12" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <path d="M10 27h28V7z" fill={LIGHT} opacity={0.4} />
      {dot(32, 19, 2.2, LIGHT, DARK)}
      {dot(38, 7, 2.4, INK, DARK)}
    </>
  ),
  'dynamic-convex-hull': () => (
    <>
      <polygon points="10,20 18,8 34,9 39,22 25,29" fill={LIGHT} stroke={DARK} strokeWidth={1.5} strokeLinejoin="round" />
      <path d="M18 8l16 14M10 20l24-11" stroke={INK} strokeWidth={1.1} strokeDasharray="2 1.5" />
      {dot(10, 20, 2.2, INK, DARK)}
      {dot(18, 8, 2.2, LIGHT, DARK)}
      {dot(34, 9, 2.4, INK, DARK)}
      {dot(39, 22, 2.2, LIGHT, DARK)}
      {dot(25, 29, 2.2, LIGHT, DARK)}
      <circle cx={42} cy={7} r={2} fill={INK} />
    </>
  ),
  'k-shortest-paths': () => (
    <>
      <path d="M8 18c8-11 24-11 32 0" fill="none" stroke={INK} strokeWidth={1.4} strokeDasharray="2.5 1.5" />
      <path d="M8 18h32" fill="none" stroke={DARK} strokeWidth={2.2} />
      <path d="M8 18c8 11 24 11 32 0" fill="none" stroke={INK} strokeWidth={1.3} />
      {dot(8, 18, 2.8, INK, DARK)}
      {dot(24, 18, 2.2, LIGHT, DARK)}
      {dot(24, 10, 2.1, LIGHT, INK)}
      {dot(24, 26, 2.1, LIGHT, INK)}
      {dot(40, 18, 2.8, LIGHT, DARK)}
    </>
  ),
  'steiner-tree': () => (
    <>
      <path d="M9 9l10 9M9 27l10-9M19 18h10M29 18l10-9M29 18l10 9" stroke={DARK} strokeWidth={1.6} />
      {dot(19, 18, 2.7, INK, DARK)}
      {dot(29, 18, 2.7, INK, DARK)}
      {[
        [9, 9],
        [9, 27],
        [39, 9],
        [39, 27],
      ].map(([x, y], i) => (
        <polygon key={i} points={`${x},${y - 3} ${x + 3},${y} ${x},${y + 3} ${x - 3},${y}`} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      ))}
    </>
  ),
  'plug-dp': () => (
    <>
      <rect x={9} y={6} width={30} height={24} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      <path d="M19 6v24M29 6v24M9 14h30M9 22h30" stroke={INK} strokeWidth={1} opacity={0.65} />
      <path d="M14 10v8h10v8h10v-8" fill="none" stroke={DARK} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {dot(14, 10, 2.1, INK, DARK)}
      {dot(34, 18, 2.1, INK, DARK)}
    </>
  ),
  'suffix-tree': () => (
    <>
      <path d="M24 6v7M24 13L12 21M24 13l12 8M12 21l-5 8M12 21l5 8M36 21l-5 8M36 21l5 8" stroke={DARK} strokeWidth={1.4} />
      <rect x={20} y={5} width={8} height={4} rx={1} fill={INK} stroke={DARK} strokeWidth={1.1} />
      {dot(12, 21, 2.3, LIGHT, INK)}
      {dot(36, 21, 2.3, LIGHT, INK)}
      {[7, 17, 31, 41].map(x => (
        <rect key={x} x={x - 1.8} y={27} width={3.6} height={3.6} fill={INK} stroke={DARK} strokeWidth={1} />
      ))}
    </>
  ),
  'minkowski-sum': () => (
    <>
      <polygon points="8,24 14,11 26,13 22,26" fill={LIGHT} stroke={INK} strokeWidth={1.4} />
      <polygon points="22,22 28,9 40,12 37,25" fill={LIGHT} stroke={DARK} strokeWidth={1.4} />
      <polygon points="15,10 34,8 41,20 32,29 14,27" fill="none" stroke={DARK} strokeWidth={1.4} strokeDasharray="3 2" />
      {dot(24, 18, 2.3, INK, DARK)}
    </>
  ),
  'circle-union-area': () => (
    <>
      <circle cx={19} cy={17} r={10} fill={LIGHT} stroke={INK} strokeWidth={1.5} />
      <circle cx={29} cy={19} r={9.5} fill={LIGHT} fillOpacity={0.7} stroke={DARK} strokeWidth={1.5} />
      <circle cx={24} cy={13} r={7.5} fill={INK} fillOpacity={0.28} stroke={DARK} strokeWidth={1.3} />
    </>
  ),

  // Rarity 7 Ace Totems
  'link-cut-tree': () => (
    <>
      <path d="M12 28l8-10 8-10" stroke={DARK} strokeWidth={2.4} strokeLinecap="round" />
      <path d="M28 8l9 10" stroke={INK} strokeWidth={1.4} strokeDasharray="2.5 2" />
      <path d="M20 18l11 9" stroke={INK} strokeWidth={1.4} strokeDasharray="2.5 2" />
      <path d="M37 18l-4 10" stroke={DARK} strokeWidth={2.2} strokeLinecap="round" />
      {dot(28, 8, 2.7, INK, DARK)}
      {dot(20, 18, 2.7, LIGHT, DARK)}
      {dot(12, 28, 2.7, INK, DARK)}
      {dot(37, 18, 2.5, LIGHT, INK)}
      {dot(31, 27, 2.3, LIGHT, INK)}
      {dot(33, 28, 2.3, INK, DARK)}
    </>
  ),
  'dynamic-dp': () => (
    <>
      <path d="M13 8v20M13 18l11-5M13 18l11 6" stroke={DARK} strokeWidth={1.6} />
      {dot(13, 8, 2.3, LIGHT, DARK)}
      {dot(13, 18, 2.5, INK, DARK)}
      {dot(13, 28, 2.3, LIGHT, DARK)}
      <rect x={23} y={9} width={18} height={18} rx={2} fill={LIGHT} stroke={DARK} strokeWidth={1.5} />
      <path d="M26 12v12M38 12v12M26 12h2M26 24h2M36 12h2M36 24h2" stroke={DARK} strokeWidth={1.2} />
      <rect x={29} y={14} width={2.5} height={2.5} fill={INK} />
      <rect x={33} y={14} width={2.5} height={2.5} fill={DARK} />
      <rect x={29} y={19} width={2.5} height={2.5} fill={DARK} />
      <rect x={33} y={19} width={2.5} height={2.5} fill={INK} />
    </>
  ),
  min25: () => (
    <>
      <rect x={6} y={7} width={36} height={22} rx={2} fill={LIGHT} stroke={DARK} strokeWidth={1.4} />
      <path d="M18 7v22M30 7v22M6 14h36M6 22h36" stroke={INK} strokeWidth={1} opacity={0.6} />
      <rect x={9} y={9} width={6} height={3} fill={INK} />
      <rect x={21} y={16} width={6} height={4} fill={DARK} />
      <rect x={33} y={24} width={6} height={3} fill={INK} />
      <path d="M12 12l12 6 12 7" fill="none" stroke={DARK} strokeWidth={1.4} />
    </>
  ),
  'half-plane': () => (
    <>
      <line x1={6} y1={24} x2={36} y2={7} stroke={DARK} strokeWidth={1.4} />
      <line x1={12} y1={7} x2={42} y2={24} stroke={DARK} strokeWidth={1.4} />
      <line x1={7} y1={28} x2={41} y2={28} stroke={INK} strokeWidth={1.6} />
      <polygon points="24,14 34,28 14,28" fill={LIGHT} stroke={DARK} strokeWidth={1.5} />
      <polygon points="24,19 29,26 19,26" fill={INK} />
    </>
  ),
  'du-jiao-sieve': () => (
    <>
      <path d="M7 29V7M7 29h34" stroke={DARK} strokeWidth={1.3} />
      <path d="M10 9c2 10 8 16 29 18" fill="none" stroke={INK} strokeWidth={1.8} />
      <rect x={11} y={18} width={5} height={11} fill={LIGHT} stroke={DARK} strokeWidth={1.1} />
      <rect x={17} y={22} width={6} height={7} fill={LIGHT} stroke={DARK} strokeWidth={1.1} />
      <rect x={24} y={25} width={11} height={4} fill={INK} stroke={DARK} strokeWidth={1.1} />
    </>
  ),
  'berlekamp-massey': () => (
    <>
      <rect x={7} y={21} width={4} height={9} fill={LIGHT} stroke={DARK} strokeWidth={1.1} />
      <rect x={14} y={17} width={4} height={13} fill={LIGHT} stroke={DARK} strokeWidth={1.1} />
      <rect x={21} y={13} width={4} height={17} fill={INK} stroke={DARK} strokeWidth={1.1} />
      <rect x={28} y={9} width={4} height={21} fill={INK} stroke={DARK} strokeWidth={1.1} />
      <rect x={35} y={6} width={4} height={24} fill={DARK} />
      <path d="M16 14c4-6 12-6 16-2" fill="none" stroke={INK} strokeWidth={1.4} strokeDasharray="2 1.5" />
    </>
  ),
  'bostan-mori': () => (
    <>
      <rect x={6} y={7} width={36} height={5} rx={1} fill={INK} stroke={DARK} strokeWidth={1.2} />
      <rect x={6} y={16} width={18} height={5} rx={1} fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
      <rect x={28} y={16} width={14} height={5} rx={1} fill={LIGHT} stroke={INK} strokeWidth={1.2} strokeDasharray="2 1.5" />
      <rect x={6} y={25} width={9} height={5} rx={1} fill={DARK} />
      <path d="M24 12l-9 4M15 21l-4.5 4" stroke={DARK} strokeWidth={1.3} />
    </>
  ),
  simplex: () => (
    <>
      <polygon points="24,6 9,25 27,30 40,18" fill={LIGHT} stroke={DARK} strokeWidth={1.5} strokeLinejoin="round" />
      <path d="M24 6l3 24M9 25l31-7" stroke={INK} strokeWidth={1.1} strokeDasharray="2 1.5" />
      <path d="M9 25l15-19 16 12" fill="none" stroke={DARK} strokeWidth={1.7} />
      {dot(9, 25, 2.2, LIGHT, DARK)}
      {dot(24, 6, 2.6, INK, DARK)}
      {dot(40, 18, 2.4, INK, DARK)}
    </>
  ),
  blossom: () => (
    <>
      <path d="M8 29l9-7" stroke={DARK} strokeWidth={1.8} strokeLinecap="round" />
      <polygon points="26,8 35,14 32,25 20,25 17,14" fill={LIGHT} stroke={DARK} strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={26} cy={17} r={3.5} fill={INK} stroke={DARK} strokeWidth={1.2} />
      {dot(26, 8, 2.1, LIGHT, DARK)}
      {dot(35, 14, 2.1, INK, DARK)}
      {dot(32, 25, 2.1, LIGHT, DARK)}
      {dot(20, 25, 2.1, INK, DARK)}
      {dot(17, 14, 2.1, LIGHT, DARK)}
      {dot(8, 29, 2.3, INK, DARK)}
    </>
  ),
  sais: () => (
    <>
      {[6, 12, 18, 24, 30, 36].map((x, idx) => (
        <rect
          key={x}
          x={x}
          y={19}
          width={5}
          height={9}
          rx={0.8}
          fill={idx % 2 === 1 ? INK : LIGHT}
          stroke={DARK}
          strokeWidth={1.2}
        />
      ))}
      <path d="M14.5 19c2-7 9-7 12 0M26.5 19c2-7 9-7 12 0" fill="none" stroke={DARK} strokeWidth={1.4} />
      <path d="M8 10h32" stroke={INK} strokeWidth={1.6} strokeDasharray="3 2" />
      {dot(14.5, 19, 1.8, LIGHT, DARK)}
      {dot(26.5, 19, 1.8, LIGHT, DARK)}
    </>
  ),
  'four-russians': () => (
    <>
      {[
        [6, 7],
        [20, 7],
        [34, 7],
      ].map(([x, y], i) => (
        <g key={i}>
          <rect x={x} y={y} width={9} height={9} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
          <path d={`M${x + 4.5} ${y}v9M${x} ${y + 4.5}h9`} stroke={INK} strokeWidth={1} />
        </g>
      ))}
      <rect x={11} y={21} width={26} height={9} rx={1.5} fill={INK} stroke={DARK} strokeWidth={1.4} />
      <path d="M17 21v9M24 21v9M31 21v9" stroke={LIGHT} strokeWidth={1.1} />
    </>
  ),
  'matroid-intersection': () => (
    <>
      <circle cx={18} cy={18} r={11} fill={LIGHT} stroke={INK} strokeWidth={1.5} />
      <circle cx={30} cy={18} r={11} fill={LIGHT} fillOpacity={0.65} stroke={DARK} strokeWidth={1.5} />
      <path d="M19 13l10 5-10 5" fill="none" stroke={DARK} strokeWidth={1.6} strokeLinejoin="round" />
      {dot(19, 13, 2, INK, DARK)}
      {dot(29, 18, 2, LIGHT, DARK)}
      {dot(19, 23, 2, INK, DARK)}
    </>
  ),
  'hu-tucker': () => (
    <>
      <path d="M24 7L14 16M24 7l10 9M14 16l-6 9M14 16l6 9M24 16l10 9" stroke={DARK} strokeWidth={1.4} />
      <path d="M8 28h32" stroke={INK} strokeWidth={1.5} />
      {dot(24, 7, 2.6, INK, DARK)}
      {dot(14, 16, 2.2, LIGHT, DARK)}
      {dot(34, 16, 2.2, LIGHT, DARK)}
      {[8, 20, 28, 38].map(x => (
        <rect key={x} x={x - 2} y={24} width={4} height={4} fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
      ))}
    </>
  ),
  'static-top-tree': () => (
    <>
      <rect x={8} y={6} width={32} height={24} rx={3} fill={LIGHT} stroke={INK} strokeWidth={1.3} strokeDasharray="3 2" />
      <rect x={14} y={13} width={20} height={14} rx={2} fill={LIGHT} stroke={DARK} strokeWidth={1.4} />
      <path d="M24 9v15M18 19h12" stroke={DARK} strokeWidth={1.6} />
      {dot(24, 9, 2.2, INK, DARK)}
      {dot(18, 19, 2.2, INK, DARK)}
      {dot(30, 19, 2.2, INK, DARK)}
      {dot(24, 24, 2.2, LIGHT, DARK)}
    </>
  ),
  runs: () => (
    <>
      <rect x={6} y={21} width={36} height={7} rx={1.5} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      <path d="M18 21v7M30 21v7" stroke={DARK} strokeWidth={1.2} />
      <path d="M6 17c3-7 9-7 12 0s9-7 12 0 9-7 12 0" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M6 9h36" stroke={DARK} strokeWidth={1.2} strokeDasharray="2 2" />
    </>
  ),
  seaweed: () => (
    <>
      <path d="M10 6c6 8-6 16 0 24M20 6c-6 8 6 16 0 24M30 6c6 8-6 16 0 24M38 6c-6 8 6 16 0 24" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M10 18h28" stroke={DARK} strokeWidth={1.1} strokeDasharray="2 2" />
      {dot(15, 13, 2, LIGHT, DARK)}
      {dot(25, 23, 2, LIGHT, DARK)}
      {dot(34, 13, 2, INK, DARK)}
    </>
  ),
  'delaunay-triangulation': () => (
    <>
      <circle cx={23} cy={18} r={12.5} fill={LIGHT} fillOpacity={0.65} stroke={INK} strokeWidth={1.3} strokeDasharray="2.5 1.8" />
      <polygon points="12,24 21,7 35,20" fill="none" stroke={DARK} strokeWidth={1.5} strokeLinejoin="round" />
      <path d="M21 7l18 4-4 9M12 24l15 6 8-10" fill="none" stroke={INK} strokeWidth={1.3} />
      {dot(12, 24, 2, INK, DARK)}
      {dot(21, 7, 2, LIGHT, DARK)}
      {dot(35, 20, 2, INK, DARK)}
      {dot(39, 11, 1.8, LIGHT, INK)}
      {dot(27, 30, 1.8, LIGHT, INK)}
    </>
  ),
  'convex-hull-3d': () => (
    <>
      <polygon points="24,5 9,15 15,29 33,29 39,15" fill={LIGHT} stroke={DARK} strokeWidth={1.5} strokeLinejoin="round" />
      <polygon points="24,5 17,19 33,29 39,15" fill={INK} fillOpacity={0.22} />
      <path d="M24 5l-7 14-8-4M17 19l-2 10M17 19l16 10M17 19l22-4" stroke={DARK} strokeWidth={1.3} fill="none" />
      <path d="M9 15h30" stroke={INK} strokeWidth={1} strokeDasharray="2 2" />
      {dot(24, 5, 2.2, INK, DARK)}
      {dot(17, 19, 2.4, LIGHT, DARK)}
    </>
  ),
};

const FAMILY_ART: Record<CardTag, () => ReactNode> = {
  sort: () => (
    <>
      <rect x={7} y={22} width={6} height={8} rx={1} fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
      <rect x={16} y={17} width={6} height={13} rx={1} fill={LIGHT} stroke={INK} strokeWidth={1.3} />
      <rect x={25} y={12} width={6} height={18} rx={1} fill={INK} stroke={DARK} strokeWidth={1.2} />
      <rect x={34} y={7} width={6} height={23} rx={1} fill={DARK} />
      <path d="M10 17c4-6 10-6 14 0" fill="none" stroke={DARK} strokeWidth={1.4} strokeLinecap="round" />
      <path d="M22 15l2 2.2-2.5.8" fill="none" stroke={DARK} strokeWidth={1.3} strokeLinecap="round" />
    </>
  ),
  search: () => (
    <>
      <line x1={7} y1={26} x2={41} y2={26} stroke={INK} strokeWidth={1.5} />
      <path d="M7 22v8M24 22v8M41 22v8" stroke={DARK} strokeWidth={1.5} />
      <circle cx={21} cy={14} r={7.2} fill={LIGHT} stroke={DARK} strokeWidth={1.6} />
      <line x1={26.5} y1={19.5} x2={34} y2={26} stroke={DARK} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={21} cy={14} r={2.2} fill={INK} />
    </>
  ),
  prefix: () => (
    <>
      <rect x={7} y={24} width={7} height={6} fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
      <rect x={16} y={19} width={7} height={11} fill={LIGHT} stroke={INK} strokeWidth={1.2} />
      <rect x={25} y={13} width={7} height={17} fill={INK} stroke={DARK} strokeWidth={1.2} />
      <rect x={34} y={7} width={7} height={23} fill={INK} stroke={DARK} strokeWidth={1.2} />
      <path d="M7 11h16v3M7 11l3-2.5M7 11l3 2.5" fill="none" stroke={DARK} strokeWidth={1.4} strokeLinecap="round" />
    </>
  ),
  'linear-ds': () => (
    <>
      <path d="M6 12h29M6 24h29" stroke={DARK} strokeWidth={1.6} strokeLinecap="round" />
      {[8, 16, 24].map((x, i) => (
        <rect key={x} x={x} y={14} width={6} height={8} rx={1} fill={i === 2 ? INK : LIGHT} stroke={DARK} strokeWidth={1.2} />
      ))}
      <path d="M36 18h6m-2.5-3l3 3-3 3" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  'tree-ds': () => (
    <>
      <path d="M24 9L14 18M24 9l10 9M14 18l-5 8M14 18l5 8M34 18l-5 8M34 18l5 8" stroke={DARK} strokeWidth={1.4} />
      <rect x={18} y={6} width={12} height={5} rx={1} fill={INK} stroke={DARK} strokeWidth={1.2} />
      <rect x={9} y={15} width={10} height={5} rx={1} fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
      <rect x={29} y={15} width={10} height={5} rx={1} fill={LIGHT} stroke={DARK} strokeWidth={1.2} />
      {[9, 19, 29, 39].map((x, i) => (
        <circle key={x} cx={x} cy={27} r={2.2} fill={i < 2 ? INK : LIGHT} stroke={DARK} strokeWidth={1.2} />
      ))}
    </>
  ),
  'graph-base': () => (
    <>
      <path d="M11 12l13-4 13 6-4 13-18 1z" fill={LIGHT} fillOpacity={0.55} stroke={DARK} strokeWidth={1.4} strokeLinejoin="round" />
      <path d="M11 12l22 15M24 8l-9 20" stroke={INK} strokeWidth={1.2} />
      {dot(11, 12, 2.5, INK, DARK)}
      {dot(24, 8, 2.5, LIGHT, DARK)}
      {dot(37, 14, 2.5, INK, DARK)}
      {dot(33, 27, 2.5, LIGHT, DARK)}
      {dot(15, 28, 2.5, LIGHT, DARK)}
    </>
  ),
  'shortest-path': () => (
    <>
      <path d="M8 18L20 9l10 7 10-5" fill="none" stroke={INK} strokeWidth={1.2} strokeDasharray="2 1.8" />
      <path d="M8 18l11 9 13-2 8-14" fill="none" stroke={DARK} strokeWidth={2.2} strokeLinejoin="round" />
      {dot(8, 18, 2.8, INK, DARK)}
      {dot(19, 27, 2.2, LIGHT, DARK)}
      {dot(32, 25, 2.2, LIGHT, DARK)}
      {dot(20, 9, 2, LIGHT, INK)}
      {dot(40, 11, 2.8, INK, DARK)}
    </>
  ),
  flow: () => (
    <>
      <path d="M8 18l11-8h10l11 8M8 18l11 8h10l11-8M19 10l10 16" stroke={INK} strokeWidth={1.3} fill="none" />
      <path d="M8 18h32" stroke={DARK} strokeWidth={2} />
      <path d="M22 15l4 3-4 3" fill="none" stroke={DARK} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      {dot(8, 18, 2.7, INK, DARK)}
      {dot(19, 10, 2.2, LIGHT, DARK)}
      {dot(19, 26, 2.2, LIGHT, DARK)}
      {dot(29, 10, 2.2, LIGHT, DARK)}
      {dot(29, 26, 2.2, LIGHT, DARK)}
      {dot(40, 18, 2.7, LIGHT, DARK)}
    </>
  ),
  'tree-algo': () => (
    <>
      <path d="M24 7v22M24 14l-11 7M24 14l11 7M13 21l-4 7M35 21l4 7" stroke={INK} strokeWidth={1.4} />
      <path d="M24 7v14l-11 0" stroke={DARK} strokeWidth={2} fill="none" />
      {dot(24, 7, 2.7, INK, DARK)}
      {dot(24, 14, 2.4, LIGHT, DARK)}
      {dot(13, 21, 2.4, INK, DARK)}
      {dot(35, 21, 2.3, LIGHT, INK)}
      {dot(24, 29, 2.2, LIGHT, INK)}
      {dot(9, 28, 2.1, LIGHT, DARK)}
      {dot(39, 28, 2.1, LIGHT, INK)}
    </>
  ),
  'number-theory': () => (
    <>
      <rect x={7} y={7} width={34} height={22} rx={2} fill={LIGHT} stroke={DARK} strokeWidth={1.4} />
      <path d="M18 7v22M29 7v22M7 14h34M7 22h34" stroke={INK} strokeWidth={1} opacity={0.65} />
      {[
        [12.5, 10.5],
        [23.5, 10.5],
        [34.5, 18],
        [12.5, 25.5],
        [34.5, 25.5],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r={2} fill={i % 2 === 0 ? INK : DARK} />
      ))}
    </>
  ),
  poly: () => (
    <>
      <line x1={7} y1={28} x2={41} y2={28} stroke={DARK} strokeWidth={1.3} />
      <path d="M8 25c4-14 9-14 14 0s10 10 18-13" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      {dot(15, 14.5, 2.1, LIGHT, DARK)}
      {dot(29, 26, 2.1, LIGHT, DARK)}
      {dot(40, 12, 2.2, INK, DARK)}
    </>
  ),
  knapsack: () => (
    <>
      <path d="M19 8c0-2.5 10-2.5 10 0" fill="none" stroke={DARK} strokeWidth={1.6} />
      <rect x={11} y={9} width={26} height={21} rx={3} fill={LIGHT} stroke={DARK} strokeWidth={1.6} />
      <rect x={14} y={13} width={9} height={6} rx={1} fill={INK} stroke={DARK} strokeWidth={1} />
      <rect x={25} y={13} width={9} height={13} rx={1} fill={INK} fillOpacity={0.45} stroke={DARK} strokeWidth={1} />
      <rect x={14} y={21} width={9} height={5} rx={1} fill={DARK} />
    </>
  ),
  'dp-opt': () => (
    <>
      <rect x={8} y={6} width={32} height={24} rx={1.5} fill={LIGHT} stroke={DARK} strokeWidth={1.4} />
      <path d="M16 6v24M24 6v24M32 6v24M8 12h32M8 18h32M8 24h32" stroke={INK} strokeWidth={0.9} opacity={0.55} />
      <path d="M12 9l8 6 8 6 8 6" fill="none" stroke={DARK} strokeWidth={1.8} strokeLinecap="round" />
      {dot(12, 9, 2, LIGHT, DARK)}
      {dot(20, 15, 2, INK, DARK)}
      {dot(28, 21, 2, INK, DARK)}
      {dot(36, 27, 2.2, DARK, DARK)}
    </>
  ),
  automaton: () => (
    <>
      <path d="M9 18h10M19 18h12M19 18c2-8 10-8 12 0" fill="none" stroke={DARK} strokeWidth={1.4} />
      <path d="M31 18c-3 7-9 7-12 0" fill="none" stroke={INK} strokeWidth={1.2} strokeDasharray="2 1.5" />
      {dot(9, 18, 2.5, LIGHT, DARK)}
      {dot(21, 18, 2.7, INK, DARK)}
      <circle cx={35} cy={18} r={4.5} fill={LIGHT} stroke={DARK} strokeWidth={1.4} />
      <circle cx={35} cy={18} r={2.3} fill={INK} />
    </>
  ),
  hash: () => (
    <>
      <rect x={6} y={9} width={15} height={18} rx={1.5} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      <path d="M11 9v18M16 9v18M6 15h15M6 21h15" stroke={INK} strokeWidth={1.1} />
      <path d="M23 18h7" stroke={DARK} strokeWidth={1.6} />
      <path d="M28 15l3 3-3 3" fill="none" stroke={DARK} strokeWidth={1.4} strokeLinecap="round" />
      <rect x={33} y={11} width={9} height={14} rx={1.5} fill={INK} stroke={DARK} strokeWidth={1.3} />
      <path d="M35 16h5M35 20h3" stroke={LIGHT} strokeWidth={1.5} strokeLinecap="round" />
    </>
  ),
  hull: () => (
    <>
      <polygon points="10,22 17,9 33,8 39,20 26,29" fill={LIGHT} stroke={DARK} strokeWidth={1.6} strokeLinejoin="round" />
      {dot(10, 22, 2.1, INK, DARK)}
      {dot(17, 9, 2.1, INK, DARK)}
      {dot(33, 8, 2.1, INK, DARK)}
      {dot(39, 20, 2.1, INK, DARK)}
      {dot(26, 29, 2.1, INK, DARK)}
      <circle cx={22} cy={18} r={1.6} fill={INK} />
      <circle cx={29} cy={20} r={1.6} fill={INK} />
      <circle cx={24} cy={23} r={1.6} fill={INK} />
    </>
  ),
  offline: () => (
    <>
      <line x1={7} y1={18} x2={41} y2={18} stroke={DARK} strokeWidth={1.6} />
      <rect x={9} y={8} width={11} height={6} rx={1} fill={LIGHT} stroke={INK} strokeWidth={1.3} />
      <rect x={25} y={8} width={13} height={6} rx={1} fill={INK} stroke={DARK} strokeWidth={1.2} />
      <rect x={15} y={22} width={18} height={6} rx={1} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
      <path d="M14 14v4M31 14v4M24 18v4" stroke={DARK} strokeWidth={1.3} />
    </>
  ),
};

const TECHNIQUE_ART: Record<string, () => ReactNode> = {
  template: () => (
    <>
      <rect x={12} y={6} width={24} height={24} rx={2} fill={LIGHT} stroke={DARK} strokeWidth={1.5} />
      <path d="M17 12h14M17 17h10M17 22h13" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <polygon points="30,6 36,12 30,12" fill={INK} stroke={DARK} strokeWidth={1} />
    </>
  ),
  coffee: () => (
    <>
      <path d="M16 7c-2 2.5 2 3.5 0 6M22 6c-2 2.5 2 3.5 0 6M28 7c-2 2.5 2 3.5 0 6" fill="none" stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
      <path d="M12 15h20v9a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6z" fill={LIGHT} stroke={DARK} strokeWidth={1.6} />
      <path d="M32 17h3.5a2.5 2.5 0 0 1 0 5H32" fill="none" stroke={DARK} strokeWidth={1.5} />
      <line x1={10} y1={31} x2={36} y2={31} stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
    </>
  ),
  music: () => (
    <>
      <circle cx={24} cy={18} r={11.5} fill={LIGHT} stroke={INK} strokeWidth={1.5} />
      <circle cx={24} cy={18} r={6.5} fill="none" stroke={DARK} strokeWidth={1.2} strokeDasharray="3 2" />
      <path d="M21 22V12l8-2v10" fill="none" stroke={DARK} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={19.5} cy={22.5} r={2.2} fill={INK} />
      <circle cx={27.5} cy={20.5} r={2.2} fill={INK} />
    </>
  ),
  dice: () => (
    <>
      <rect x={12} y={7} width={22} height={22} rx={3.5} fill={LIGHT} stroke={DARK} strokeWidth={1.7} />
      <path d="M34 11l3 3v17a3 3 0 0 1-3 3H16l-2-3" fill={INK} fillOpacity={0.35} stroke={DARK} strokeWidth={1.2} strokeLinejoin="round" />
      {[
        [18, 13],
        [28, 13],
        [23, 18],
        [18, 23],
        [28, 23],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r={2} fill={i === 2 ? DARK : INK} />
      ))}
    </>
  ),
  bug: () => (
    <>
      <circle cx={24} cy={18} r={12} fill="none" stroke={INK} strokeWidth={1.2} strokeDasharray="3 2" />
      <ellipse cx={24} cy={20} rx={6.5} ry={8} fill={LIGHT} stroke={DARK} strokeWidth={1.5} />
      <path d="M24 12v16M14 16l4 2M34 16l-4 2M13 21h5M30 21h5M15 26l4-2M33 26l-4-2" stroke={DARK} strokeWidth={1.4} strokeLinecap="round" />
      <path d="M20 9l2 3M28 9l-2 3" stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
    </>
  ),
  lightning: () => (
    <>
      <polygon points="27,5 15,19 23,19 20,31 33,16 25,16" fill={LIGHT} stroke={DARK} strokeWidth={1.6} strokeLinejoin="round" />
      <path d="M9 12h6M8 18h4M33 24h6" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
    </>
  ),
  recycle: () => (
    <>
      <path d="M13 15a11 11 0 0 1 20-4" fill="none" stroke={DARK} strokeWidth={2} strokeLinecap="round" />
      <path d="M35 21a11 11 0 0 1-20 4" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <polygon points="34,7 35,14 28,12" fill={DARK} />
      <polygon points="14,29 13,22 20,24" fill={INK} />
      <rect x={20} y={14} width={8} height={8} rx={1.5} fill={LIGHT} stroke={DARK} strokeWidth={1.3} />
    </>
  ),
  cpu: () => (
    <>
      <path d="M18 6v4M24 6v4M30 6v4M18 26v4M24 26v4M30 26v4M10 14h4M10 22h4M34 14h4M34 22h4" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
      <rect x={14} y={10} width={20} height={16} rx={2} fill={LIGHT} stroke={DARK} strokeWidth={1.6} />
      <rect x={18} y={14} width={5} height={8} rx={1} fill={INK} />
      <rect x={25} y={14} width={5} height={8} rx={1} fill={DARK} />
    </>
  ),
  blueprint: () => (
    <>
      <rect x={8} y={7} width={32} height={22} rx={1.5} fill={LIGHT} stroke={DARK} strokeWidth={1.5} />
      <path d="M16 7v22M24 7v22M32 7v22M8 14h32M8 21h32" stroke={INK} strokeWidth={0.9} opacity={0.55} />
      <path d="M13 24L22 12l6 7 7-8" fill="none" stroke={DARK} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
      {dot(35, 11, 2.2, INK, DARK)}
    </>
  ),
  book: () => (
    <>
      <path d="M8 9c5-2 11-1 16 2 5-3 11-4 16-2v18c-5-2-11-1-16 2-5-3-11-4-16-2z" fill={LIGHT} stroke={DARK} strokeWidth={1.5} strokeLinejoin="round" />
      <line x1={24} y1={11} x2={24} y2={29} stroke={DARK} strokeWidth={1.4} />
      <path d="M12 14h7M12 19h7M29 14h7M29 19h5" stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
      <polygon points="31,20 35,20 35,30 33,28 31,30" fill={INK} />
    </>
  ),
  board: () => (
    <>
      <rect x={8} y={7} width={32} height={20} rx={2} fill={LIGHT} stroke={DARK} strokeWidth={1.5} />
      <path d="M18 27v4M30 27v4M14 31h20" stroke={DARK} strokeWidth={1.5} strokeLinecap="round" />
      <rect x={12} y={11} width={16} height={3} fill={DARK} />
      <rect x={12} y={16} width={22} height={3} fill={INK} />
      <rect x={12} y={21} width={12} height={3} fill={INK} fillOpacity={0.55} />
      <circle cx={34} cy={12.5} r={2} fill={INK} />
    </>
  ),
};

function resolveArt(card: CardDefinition): ReactNode {
  const ace = ACE_ART[card.id];
  if (ace) return ace();

  if (card.type === 'algorithm') {
    const primaryTag = card.tags?.[0];
    if (primaryTag && FAMILY_ART[primaryTag]) {
      return FAMILY_ART[primaryTag]();
    }
  }

  const tech = TECHNIQUE_ART[card.art];
  if (tech) return tech();

  return FAMILY_ART['graph-base']();
}

/** Layered retro-arcade vector artwork for algorithm and technique cards. */
export function CardArt({ card, className = '' }: { card: CardDefinition; className?: string }) {
  return (
    <svg
      className={`card-art-svg pixel-art ${className}`.trim()}
      viewBox="0 0 48 36"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
    >
      {resolveArt(card)}
    </svg>
  );
}
