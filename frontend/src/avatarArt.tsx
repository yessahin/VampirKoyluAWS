/**
 * 100 özgün çizgi film tarzı karakter — tamamen kodla çizilen SVG'ler (dış görsel yok).
 * Her karakter: aile (kind) + varyant (0-9) → renkler, gözler, ağız ve aksesuarlar.
 */
import type { ReactNode } from 'react';
import type { AvatarKind } from '@vk/shared';

const SKIN = ['#ffdbac', '#f9d4b4', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#f5c7a9', '#d9a066', '#ffe0bd', '#b5754a'];
const HAIR = ['#2b1b12', '#5a3825', '#a0522d', '#d4a017', '#e25822', '#1a1a1a', '#7b3f00', '#f5deb3', '#7c3aed', '#2563eb'];
const SHIRT = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16'];
const INK = '#2a2233';

type EyeStyle = 'dot' | 'big' | 'happy' | 'wink' | 'sleepy' | 'star';
type MouthStyle = 'smile' | 'grin' | 'o' | 'smirk' | 'tongue' | 'flat';
const EYES: EyeStyle[] = ['big', 'dot', 'happy', 'big', 'wink', 'dot', 'sleepy', 'big', 'star', 'happy'];
const MOUTHS: MouthStyle[] = ['smile', 'grin', 'o', 'smirk', 'tongue', 'smile', 'grin', 'flat', 'smile', 'tongue'];

function Eyes({ style, y = 48, color = INK, gap = 9 }: { style: EyeStyle; y?: number; color?: string; gap?: number }) {
  const xs = [50 - gap, 50 + gap];
  const open = (x: number, k: number) => (
    <g key={k}>
      <ellipse cx={x} cy={y} rx={5} ry={6} fill="#fff" stroke={INK} strokeWidth={1} />
      <circle cx={x + 0.8} cy={y + 1} r={3} fill={color} />
      <circle cx={x + 1.8} cy={y - 0.5} r={1.1} fill="#fff" />
    </g>
  );
  const arc = (x: number, k: number) => (
    <path key={k} d={`M${x - 4} ${y + 1} Q${x} ${y - 4} ${x + 4} ${y + 1}`} stroke={INK} strokeWidth={2} fill="none" strokeLinecap="round" />
  );
  switch (style) {
    case 'dot':
      return <>{xs.map((x, k) => <circle key={k} cx={x} cy={y} r={2.8} fill={color} />)}</>;
    case 'big':
      return <>{xs.map(open)}</>;
    case 'happy':
      return <>{xs.map(arc)}</>;
    case 'wink':
      return (
        <>
          {open(xs[0], 0)}
          {arc(xs[1], 1)}
        </>
      );
    case 'sleepy':
      return (
        <>
          {xs.map((x, k) => (
            <g key={k}>
              <path d={`M${x - 4} ${y} Q${x} ${y + 4} ${x + 4} ${y}`} stroke={INK} strokeWidth={2} fill="none" strokeLinecap="round" />
            </g>
          ))}
        </>
      );
    case 'star':
      return (
        <>
          {xs.map((x, k) => (
            <path
              key={k}
              d={`M${x} ${y - 5} L${x + 1.5} ${y - 1.5} L${x + 5} ${y - 1.2} L${x + 2.3} ${y + 1.2} L${x + 3.2} ${y + 5} L${x} ${y + 3} L${x - 3.2} ${y + 5} L${x - 2.3} ${y + 1.2} L${x - 5} ${y - 1.2} L${x - 1.5} ${y - 1.5} Z`}
              fill="#f59e0b"
              stroke={INK}
              strokeWidth={0.8}
            />
          ))}
        </>
      );
  }
}

function Mouth({ style, y = 60 }: { style: MouthStyle; y?: number }) {
  const s = { stroke: INK, strokeWidth: 2, strokeLinecap: 'round' as const };
  switch (style) {
    case 'smile':
      return <path d={`M43 ${y - 1} Q50 ${y + 5} 57 ${y - 1}`} fill="none" {...s} />;
    case 'grin':
      return <path d={`M42 ${y - 2} Q50 ${y + 8} 58 ${y - 2} Z`} fill="#fff" {...s} strokeWidth={1.5} />;
    case 'o':
      return <ellipse cx={50} cy={y + 1} rx={3} ry={3.6} fill="#7f1d1d" stroke={INK} strokeWidth={1.2} />;
    case 'smirk':
      return <path d={`M44 ${y + 1} Q52 ${y + 3} 57 ${y - 2}`} fill="none" {...s} />;
    case 'tongue':
      return (
        <g>
          <path d={`M42 ${y - 2} Q50 ${y + 8} 58 ${y - 2} Z`} fill="#7f1d1d" {...s} strokeWidth={1.5} />
          <ellipse cx={50} cy={y + 3} rx={3.5} ry={2.2} fill="#f472b6" />
        </g>
      );
    case 'flat':
      return <path d={`M45 ${y + 1} L55 ${y + 1}`} {...s} />;
  }
}

const Cheeks = ({ y = 55 }: { y?: number }) => (
  <>
    <circle cx={37} cy={y} r={3.5} fill="#f87171" opacity={0.35} />
    <circle cx={63} cy={y} r={3.5} fill="#f87171" opacity={0.35} />
  </>
);

const Shoulders = ({ color }: { color: string }) => (
  <path d="M14 100 Q16 76 50 74 Q84 76 86 100 Z" fill={color} stroke={INK} strokeWidth={1.5} />
);

const Head = ({ skin, rx = 24, ry = 24 }: { skin: string; rx?: number; ry?: number }) => (
  <ellipse cx={50} cy={48} rx={rx} ry={ry} fill={skin} stroke={INK} strokeWidth={1.5} />
);

const Glasses = ({ dark = false }: { dark?: boolean }) => (
  <g stroke={INK} strokeWidth={1.6} fill={dark ? '#111' : 'rgba(255,255,255,0.25)'}>
    <circle cx={41} cy={48} r={6.5} />
    <circle cx={59} cy={48} r={6.5} />
    <path d="M47.5 48 L52.5 48" fill="none" />
  </g>
);

const Mustache = ({ color }: { color: string }) => (
  <path d="M40 57 Q45 52 50 56 Q55 52 60 57 Q55 59 50 57.5 Q45 59 40 57 Z" fill={color} stroke={INK} strokeWidth={1} />
);

const Crown = ({ y = 22 }: { y?: number }) => (
  <path
    d={`M33 ${y + 8} L33 ${y - 4} L40 ${y + 2} L50 ${y - 8} L60 ${y + 2} L67 ${y - 4} L67 ${y + 8} Z`}
    fill="#facc15"
    stroke={INK}
    strokeWidth={1.5}
  />
);

function body(kind: AvatarKind, v: number): ReactNode {
  const skin = SKIN[(v * 7 + 3) % 10];
  const hair = HAIR[(v * 3 + kind.length) % 10];
  const shirt = SHIRT[(v * 7 + kind.length * 3) % 10];
  const eyes = EYES[v];
  const mouth = MOUTHS[(v + 3) % 10];

  switch (kind) {
    case 'girl': {
      const pigtails = v % 3 === 1;
      const bow = v % 2 === 0;
      return (
        <>
          <Shoulders color={shirt} />
          {pigtails ? (
            <>
              <circle cx={23} cy={46} r={10} fill={hair} stroke={INK} strokeWidth={1.5} />
              <circle cx={77} cy={46} r={10} fill={hair} stroke={INK} strokeWidth={1.5} />
            </>
          ) : (
            <rect x={23} y={26} width={54} height={50} rx={24} fill={hair} stroke={INK} strokeWidth={1.5} />
          )}
          <Head skin={skin} />
          <path d="M26 46 Q28 22 50 22 Q72 22 74 46 Q64 33 50 36 Q36 33 26 46 Z" fill={hair} stroke={INK} strokeWidth={1.5} />
          {bow && (
            <g fill={SHIRT[(v + 5) % 10]} stroke={INK} strokeWidth={1.2}>
              <path d="M62 26 L72 20 L72 32 Z" />
              <path d="M62 26 L52 20 L52 32 Z" />
              <circle cx={62} cy={26} r={2.5} />
            </g>
          )}
          <Eyes style={eyes} />
          <Cheeks />
          <Mouth style={mouth} />
        </>
      );
    }
    case 'boy': {
      const cap = v % 3 === 0;
      const spiky = v % 3 === 2;
      return (
        <>
          <Shoulders color={shirt} />
          <circle cx={26} cy={50} r={5} fill={skin} stroke={INK} strokeWidth={1.5} />
          <circle cx={74} cy={50} r={5} fill={skin} stroke={INK} strokeWidth={1.5} />
          <Head skin={skin} />
          {cap ? (
            <>
              <path d="M26 40 Q27 20 50 20 Q73 20 74 40 Z" fill={SHIRT[(v + 4) % 10]} stroke={INK} strokeWidth={1.5} />
              <path d="M50 38 L84 38 Q84 44 70 43 L50 42 Z" fill={SHIRT[(v + 4) % 10]} stroke={INK} strokeWidth={1.5} />
            </>
          ) : spiky ? (
            <path
              d="M26 44 L24 30 L32 34 L34 20 L42 28 L48 16 L54 28 L62 18 L66 32 L76 28 L74 44 Q62 32 50 33 Q38 32 26 44 Z"
              fill={hair}
              stroke={INK}
              strokeWidth={1.5}
            />
          ) : (
            <path d="M26 46 Q25 20 50 20 Q75 20 74 46 Q70 32 50 31 Q32 30 26 46 Z" fill={hair} stroke={INK} strokeWidth={1.5} />
          )}
          <Eyes style={eyes} />
          <Cheeks />
          <Mouth style={mouth} />
        </>
      );
    }
    case 'elder': {
      const grey = ['#e5e7eb', '#d1d5db', '#f3f4f6', '#9ca3af'][v % 4];
      const beard = v % 2 === 0;
      const bun = v % 4 === 1 || v % 4 === 3;
      return (
        <>
          <Shoulders color={shirt} />
          {bun && <circle cx={50} cy={22} r={9} fill={grey} stroke={INK} strokeWidth={1.5} />}
          <Head skin={skin} />
          {bun ? (
            <path d="M26 46 Q26 24 50 24 Q74 24 74 46 Q66 32 50 33 Q34 32 26 46 Z" fill={grey} stroke={INK} strokeWidth={1.5} />
          ) : (
            <>
              <path d="M26 50 Q24 36 32 32 Q30 42 33 48 Z" fill={grey} stroke={INK} strokeWidth={1.2} />
              <path d="M74 50 Q76 36 68 32 Q70 42 67 48 Z" fill={grey} stroke={INK} strokeWidth={1.2} />
            </>
          )}
          {beard && <path d="M30 54 Q32 78 50 80 Q68 78 70 54 Q62 64 50 64 Q38 64 30 54 Z" fill={grey} stroke={INK} strokeWidth={1.5} />}
          <Eyes style={eyes === 'star' ? 'happy' : eyes} gap={9} />
          {v % 3 !== 2 && <Glasses />}
          {beard ? <Mustache color={grey} /> : <Mouth style={mouth} />}
          {!beard && <Cheeks />}
        </>
      );
    }
    case 'pirate': {
      const bandana = SHIRT[(v * 3) % 10];
      const hat = v % 3 === 0;
      return (
        <>
          <Shoulders color={['#1f2937', '#7c2d12', '#1e3a8a'][v % 3]} />
          <Head skin={skin} />
          {v % 2 === 1 && <path d="M30 56 Q32 76 50 78 Q68 76 70 56 Q60 66 50 65 Q40 66 30 56 Z" fill={hair} stroke={INK} strokeWidth={1.5} />}
          {hat ? (
            <>
              <path d="M18 34 Q50 4 82 34 Q50 26 18 34 Z" fill="#111827" stroke={INK} strokeWidth={1.5} />
              <circle cx={50} cy={22} r={3.5} fill="#f9fafb" />
            </>
          ) : (
            <>
              <path d="M26 42 Q26 22 50 22 Q74 22 74 42 Z" fill={bandana} stroke={INK} strokeWidth={1.5} />
              <path d="M74 38 L84 34 L82 44 Z" fill={bandana} stroke={INK} strokeWidth={1.2} />
              {[34, 44, 54, 64].map((x) => (
                <circle key={x} cx={x} cy={33} r={1.6} fill="#fff" />
              ))}
            </>
          )}
          <circle cx={41} cy={48} r={3} fill={INK} />
          <path d="M28 38 L72 56" stroke={INK} strokeWidth={1.5} />
          <ellipse cx={59} cy={49} rx={6} ry={5.5} fill="#111" />
          <Mouth style={mouth === 'o' ? 'grin' : mouth} />
          {v % 2 === 0 && <circle cx={73} cy={58} r={2.5} fill="none" stroke="#facc15" strokeWidth={1.5} />}
        </>
      );
    }
    case 'robot': {
      const metal = ['#9ca3af', '#93c5fd', '#fcd34d', '#a7f3d0', '#c4b5fd', '#fca5a5', '#d1d5db', '#7dd3fc', '#fdba74', '#86efac'][v];
      const glow = ['#22d3ee', '#f43f5e', '#a3e635', '#facc15', '#38bdf8'][v % 5];
      const round = v % 2 === 1;
      return (
        <>
          <rect x={22} y={76} width={56} height={30} rx={6} fill={metal} stroke={INK} strokeWidth={1.5} />
          <rect x={44} y={70} width={12} height={8} fill="#6b7280" stroke={INK} strokeWidth={1.2} />
          <line x1={50} y1={22} x2={50} y2={12} stroke={INK} strokeWidth={2} />
          <circle cx={50} cy={11} r={4} fill={glow} stroke={INK} strokeWidth={1.2} />
          <rect x={26} y={22} width={48} height={50} rx={round ? 20 : 7} fill={metal} stroke={INK} strokeWidth={1.5} />
          <rect x={20} y={40} width={6} height={14} rx={2} fill="#6b7280" stroke={INK} strokeWidth={1} />
          <rect x={74} y={40} width={6} height={14} rx={2} fill="#6b7280" stroke={INK} strokeWidth={1} />
          {v % 3 === 0 ? (
            <rect x={33} y={40} width={34} height={10} rx={5} fill="#111827" stroke={INK} />
          ) : (
            <>
              <rect x={34} y={40} width={11} height={10} rx={2} fill="#111827" />
              <rect x={55} y={40} width={11} height={10} rx={2} fill="#111827" />
            </>
          )}
          {v % 3 === 0 ? (
            <rect x={37} y={43} width={26} height={4} rx={2} fill={glow} />
          ) : (
            <>
              <circle cx={39.5} cy={45} r={3} fill={glow} />
              <circle cx={60.5} cy={45} r={3} fill={glow} />
            </>
          )}
          <rect x={38} y={57} width={24} height={8} rx={2} fill="#f9fafb" stroke={INK} strokeWidth={1.2} />
          {[44, 50, 56].map((x) => (
            <line key={x} x1={x} y1={57} x2={x} y2={65} stroke={INK} strokeWidth={1} />
          ))}
          <circle cx={30} cy={27} r={1.6} fill={INK} />
          <circle cx={70} cy={27} r={1.6} fill={INK} />
        </>
      );
    }
    case 'alien': {
      const col = ['#86efac', '#a5b4fc', '#5eead4', '#f0abfc', '#bef264', '#7dd3fc', '#c4b5fd', '#6ee7b7', '#fda4af', '#a3e635'][v];
      const three = v % 4 === 3;
      return (
        <>
          <Shoulders color={['#4b5563', '#1e293b', '#334155'][v % 3]} />
          <line x1={40} y1={26} x2={32} y2={10} stroke={INK} strokeWidth={2} />
          <line x1={60} y1={26} x2={68} y2={10} stroke={INK} strokeWidth={2} />
          <circle cx={32} cy={9} r={4} fill={SHIRT[v]} stroke={INK} strokeWidth={1.2} />
          <circle cx={68} cy={9} r={4} fill={SHIRT[v]} stroke={INK} strokeWidth={1.2} />
          <ellipse cx={50} cy={48} rx={25} ry={27} fill={col} stroke={INK} strokeWidth={1.5} />
          {three ? (
            <>
              {[38, 50, 62].map((x) => (
                <g key={x}>
                  <ellipse cx={x} cy={46} rx={4.5} ry={6} fill="#111827" />
                  <circle cx={x + 1.3} cy={44} r={1.3} fill="#fff" />
                </g>
              ))}
            </>
          ) : (
            <>
              <ellipse cx={40} cy={46} rx={7} ry={9} fill="#111827" transform="rotate(-15 40 46)" />
              <ellipse cx={60} cy={46} rx={7} ry={9} fill="#111827" transform="rotate(15 60 46)" />
              <circle cx={42} cy={43} r={2} fill="#fff" />
              <circle cx={62} cy={43} r={2} fill="#fff" />
            </>
          )}
          <Mouth style={mouth} y={63} />
        </>
      );
    }
    case 'cat': {
      const fur = ['#fb923c', '#9ca3af', '#1f2937', '#f5f5f4', '#fcd34d', '#a16207', '#78716c', '#fdba74', '#d6d3d1', '#e7e5e4'][v];
      const dark = v === 2;
      const ink = dark ? '#e5e7eb' : INK;
      return (
        <>
          <Shoulders color={shirt} />
          <path d="M28 40 L26 14 L46 28 Z" fill={fur} stroke={INK} strokeWidth={1.5} />
          <path d="M72 40 L74 14 L54 28 Z" fill={fur} stroke={INK} strokeWidth={1.5} />
          <path d="M31 34 L30 21 L40 29 Z" fill="#f9a8d4" />
          <path d="M69 34 L70 21 L60 29 Z" fill="#f9a8d4" />
          <Head skin={fur} rx={25} ry={23} />
          {v % 3 === 1 && (
            <g stroke={dark ? '#4b5563' : '#78350f'} strokeWidth={2} opacity={0.5}>
              <path d="M44 27 L45 33" />
              <path d="M50 26 L50 32" />
              <path d="M56 27 L55 33" />
            </g>
          )}
          <g>
            <ellipse cx={41} cy={47} rx={4.5} ry={5.5} fill={['#84cc16', '#f59e0b', '#38bdf8'][v % 3]} stroke={INK} />
            <ellipse cx={59} cy={47} rx={4.5} ry={5.5} fill={['#84cc16', '#f59e0b', '#38bdf8'][v % 3]} stroke={INK} />
            <ellipse cx={41} cy={47} rx={1.3} ry={4} fill="#111" />
            <ellipse cx={59} cy={47} rx={1.3} ry={4} fill="#111" />
          </g>
          <path d="M47.5 55 L52.5 55 L50 58 Z" fill="#f472b6" />
          <path d="M50 58 Q47 62 44 60 M50 58 Q53 62 56 60" stroke={ink} strokeWidth={1.5} fill="none" strokeLinecap="round" />
          <g stroke={ink} strokeWidth={1} strokeLinecap="round">
            <path d="M36 56 L22 53" />
            <path d="M36 59 L22 60" />
            <path d="M64 56 L78 53" />
            <path d="M64 59 L78 60" />
          </g>
        </>
      );
    }
    case 'bear': {
      const panda = v === 3;
      const fur = ['#a16207', '#d97706', '#78350f', '#f9fafb', '#92400e', '#b45309', '#fef3c7', '#854d0e', '#fde68a', '#c2410c'][v];
      const ear = panda ? '#111' : fur;
      return (
        <>
          <Shoulders color={shirt} />
          <circle cx={30} cy={28} r={9} fill={ear} stroke={INK} strokeWidth={1.5} />
          <circle cx={70} cy={28} r={9} fill={ear} stroke={INK} strokeWidth={1.5} />
          <circle cx={30} cy={28} r={4.5} fill={panda ? '#374151' : '#fbcfe8'} />
          <circle cx={70} cy={28} r={4.5} fill={panda ? '#374151' : '#fbcfe8'} />
          <Head skin={fur} rx={25} ry={24} />
          {panda && (
            <>
              <ellipse cx={40} cy={47} rx={7} ry={8} fill="#111" transform="rotate(20 40 47)" />
              <ellipse cx={60} cy={47} rx={7} ry={8} fill="#111" transform="rotate(-20 60 47)" />
            </>
          )}
          <ellipse cx={50} cy={58} rx={11} ry={8} fill={panda ? '#f3f4f6' : '#fef3c7'} stroke={INK} strokeWidth={1.2} />
          <ellipse cx={50} cy={54.5} rx={3.5} ry={2.5} fill="#1f2937" />
          {panda ? (
            <>
              <circle cx={41} cy={47} r={2.2} fill="#fff" />
              <circle cx={59} cy={47} r={2.2} fill="#fff" />
            </>
          ) : (
            <Eyes style={eyes === 'star' ? 'dot' : eyes} y={46} />
          )}
          <path d="M50 57 Q47 62 44 60 M50 57 Q53 62 56 60" stroke={INK} strokeWidth={1.5} fill="none" strokeLinecap="round" />
          {v % 4 === 1 && <path d="M38 76 L50 82 L62 76 L62 88 L50 82 L38 88 Z" fill="#ef4444" stroke={INK} strokeWidth={1.2} />}
        </>
      );
    }
    case 'monster': {
      const col = ['#a78bfa', '#2dd4bf', '#f472b6', '#fb923c', '#60a5fa', '#4ade80', '#f87171', '#facc15', '#c084fc', '#38bdf8'][v];
      const cyclops = v % 3 === 0;
      return (
        <>
          <path d="M14 100 Q16 74 50 72 Q84 74 86 100 Z" fill={col} stroke={INK} strokeWidth={1.5} />
          <path d="M30 30 L24 12 L40 24 Z" fill="#fef3c7" stroke={INK} strokeWidth={1.5} />
          <path d="M70 30 L76 12 L60 24 Z" fill="#fef3c7" stroke={INK} strokeWidth={1.5} />
          <path d="M24 52 Q22 22 50 22 Q78 22 76 52 Q76 74 50 74 Q24 74 24 52 Z" fill={col} stroke={INK} strokeWidth={1.5} />
          {[34, 46, 60].map((x, i) => (
            <circle key={x} cx={x} cy={[64, 30, 66][i]} r={2.5} fill="#000" opacity={0.12} />
          ))}
          {cyclops ? (
            <g>
              <circle cx={50} cy={44} r={11} fill="#fff" stroke={INK} strokeWidth={1.5} />
              <circle cx={51} cy={45} r={5.5} fill={SHIRT[(v + 2) % 10]} />
              <circle cx={51} cy={45} r={2.8} fill="#111" />
              <circle cx={53} cy={42} r={1.5} fill="#fff" />
            </g>
          ) : (
            <Eyes style={eyes} y={44} gap={10} />
          )}
          <path d="M38 58 Q50 70 62 58 Z" fill="#7f1d1d" stroke={INK} strokeWidth={1.5} />
          <path d="M42 59 L44 63 L46 59.5 Z M54 59.5 L56 63 L58 59 Z" fill="#fff" />
        </>
      );
    }
    case 'royal': {
      const role = v;
      const robe = ['#7c3aed', '#be185d', '#1d4ed8', '#db2777', '#4b5563', '#b45309', '#065f46', '#9d174d', '#0f766e', '#1e40af'][v];
      if (role === 4) {
        // şövalye: miğfer
        return (
          <>
            <Shoulders color="#9ca3af" />
            <path d="M26 72 L26 40 Q26 18 50 18 Q74 18 74 40 L74 72 Z" fill="#d1d5db" stroke={INK} strokeWidth={1.5} />
            <rect x={30} y={42} width={40} height={6} rx={3} fill="#111827" />
            {[38, 46, 54, 62].map((x) => (
              <circle key={x} cx={x} cy={58} r={1.5} fill="#6b7280" />
            ))}
            <path d="M50 18 Q60 6 70 10 Q60 12 54 20 Z" fill="#ef4444" stroke={INK} strokeWidth={1.2} />
          </>
        );
      }
      if (role === 9) {
        // büyücü: sivri şapka + uzun sakal
        return (
          <>
            <Shoulders color={robe} />
            <Head skin={skin} />
            <path d="M30 56 Q32 86 50 90 Q68 86 70 56 Q60 66 50 65 Q40 66 30 56 Z" fill="#f3f4f6" stroke={INK} strokeWidth={1.5} />
            <path d="M20 34 L50 -2 L80 34 Q50 26 20 34 Z" fill={robe} stroke={INK} strokeWidth={1.5} />
            <path d="M44 14 L46 18 L50 18 L47 21 L48 25 L44 22.5 L40 25 L41 21 L38 18 L42 18 Z" fill="#facc15" />
            <Eyes style="happy" y={47} />
            <Mustache color="#f3f4f6" />
          </>
        );
      }
      const female = role % 2 === 1;
      return (
        <>
          <Shoulders color={robe} />
          <path d="M30 80 Q50 88 70 80" stroke="#facc15" strokeWidth={3} fill="none" />
          {female && <rect x={23} y={28} width={54} height={50} rx={24} fill={hair} stroke={INK} strokeWidth={1.5} />}
          <Head skin={skin} />
          <path d="M26 46 Q26 26 50 26 Q74 26 74 46 Q64 36 50 37 Q36 36 26 46 Z" fill={hair} stroke={INK} strokeWidth={1.5} />
          {role === 6 || role === 8 ? (
            <>
              <path d="M28 32 Q50 12 72 32 Z" fill={robe} stroke={INK} strokeWidth={1.5} />
              <circle cx={50} cy={22} r={3} fill="#facc15" stroke={INK} />
            </>
          ) : (
            <Crown y={role % 2 ? 26 : 24} />
          )}
          <Eyes style={eyes} />
          <Cheeks />
          {!female && role % 4 === 0 ? <Mustache color={hair} /> : <Mouth style={mouth} />}
        </>
      );
    }
  }
}

/** Karakter çizimi (dairesel çerçeve içinde) */
export function CharacterArt({ kind, variant, bg }: { kind: AvatarKind; variant: number; bg: string }) {
  const clip = `clip-${kind}-${variant}`;
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <circle cx={50} cy={50} r={50} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width={100} height={100} fill={bg} />
        {body(kind, variant)}
      </g>
    </svg>
  );
}
