// Tiere der Stille-Safari — eigene, flache Zeichnungen statt Emoji (Wunsch des
// Nutzers, 04.12.2026): Emoji sehen je Geraet anders aus und passten nicht zur
// gezeichneten Landschaft. Alle schauen nach LINKS (wie die meisten Emoji), die
// Safari spiegelt fuer die andere Laufrichtung. Fuesse stehen auf der Unterkante
// der viewBox, damit jedes Tier auf seinem Platz steht.
//
// `hoehe` ist die Groesse im Verhaeltnis zueinander (Giraffe gross, Erdmaennchen
// klein); die Tiefe in der Landschaft skaliert zusaetzlich.

const AUGE = (x, y, r = 1.8) => <circle cx={x} cy={y} r={r} fill="#1d1d1f" />;
const beine = (xs, y1, y2, w, farbe) => xs.map((x, i) => <rect key={i} x={x} y={y1} width={w} height={y2 - y1} rx={w / 2} fill={farbe} />);

export const SAFARI_TIERE = {
  giraffe: {
    hoehe: 2.7, vb: "0 0 100 132",
    bild: (
      <g>
        {beine([44, 52, 70, 78], 84, 130, 5, "#c98c3a")}
        <path d="M44 80 L26 22 L36 18 L56 74 Z" fill="#e3a94f" />
        <ellipse cx="62" cy="78" rx="26" ry="13" fill="#e3a94f" />
        <path d="M88 74 q8 8 4 22" stroke="#c98c3a" strokeWidth="2" fill="none" />
        <ellipse cx="25" cy="19" rx="12" ry="7" fill="#e3a94f" transform="rotate(-12 25 19)" />
        <line x1="27" y1="12" x2="25" y2="4" stroke="#8a5a28" strokeWidth="2" />
        <line x1="32" y1="12" x2="32" y2="4" stroke="#8a5a28" strokeWidth="2" />
        <circle cx="25" cy="4" r="2" fill="#8a5a28" /><circle cx="32" cy="4" r="2" fill="#8a5a28" />
        {[[58, 74], [70, 80], [50, 82], [76, 72], [38, 50], [32, 34], [44, 64], [64, 86]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="4" fill="#a8652b" opacity="0.85" />
        ))}
        {AUGE(20, 18)}
      </g>
    ),
  },
  elefant: {
    hoehe: 2.0, vb: "0 0 110 90",
    bild: (
      <g>
        {beine([40, 52, 74, 86], 56, 88, 11, "#8d949b")}
        <ellipse cx="66" cy="46" rx="36" ry="26" fill="#9ca3aa" />
        <path d="M100 42 q8 6 6 16" stroke="#8d949b" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="32" cy="38" r="18" fill="#9ca3aa" />
        <ellipse cx="42" cy="38" rx="12" ry="17" fill="#868d94" />
        <path d="M18 44 q-10 16 -4 34" stroke="#9ca3aa" strokeWidth="9" fill="none" strokeLinecap="round" />
        <path d="M22 52 q-6 6 -12 4" stroke="#f4f1e8" strokeWidth="3" fill="none" strokeLinecap="round" />
        {AUGE(26, 34)}
      </g>
    ),
  },
  zebra: {
    hoehe: 1.6, vb: "0 0 100 80",
    bild: (
      <g>
        {beine([40, 48, 70, 78], 50, 78, 6, "#f2f2f2")}
        <path d="M40 46 L24 18 L34 14 L52 40 Z" fill="#f2f2f2" />
        <ellipse cx="62" cy="44" rx="28" ry="14" fill="#f2f2f2" />
        <path d="M88 40 q8 10 6 22" stroke="#1d1d1f" strokeWidth="3" fill="none" strokeLinecap="round" />
        <ellipse cx="22" cy="18" rx="12" ry="7" fill="#f2f2f2" transform="rotate(-25 22 18)" />
        <path d="M26 12 L44 40" stroke="#1d1d1f" strokeWidth="4" />
        {[46, 54, 62, 70, 78].map((x, i) => <path key={i} d={`M${x} 31 q3 13 -1 26`} stroke="#1d1d1f" strokeWidth="3.5" fill="none" />)}
        {[32, 38].map((x, i) => <path key={`h${i}`} d={`M${x} ${24 + i * 6} l10 -5`} stroke="#1d1d1f" strokeWidth="3" />)}
        {[42, 50, 72, 80].map((x, i) => <rect key={`b${i}`} x={x - 2} y="62" width="6" height="3" fill="#1d1d1f" />)}
        <ellipse cx="13" cy="22" rx="4" ry="3.5" fill="#1d1d1f" />
        {AUGE(20, 15)}
      </g>
    ),
  },
  loewe: {
    hoehe: 1.35, vb: "0 0 100 66",
    bild: (
      <g>
        {beine([40, 50, 70, 80], 44, 64, 7, "#d39b3e")}
        <ellipse cx="62" cy="38" rx="28" ry="13" fill="#e2ad52" />
        <path d="M88 34 q14 -4 12 -16" stroke="#d39b3e" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="99" cy="17" r="4" fill="#8a4f22" />
        <circle cx="30" cy="28" r="17" fill="#9c5a26" />
        <circle cx="26" cy="30" r="11" fill="#e2ad52" />
        <ellipse cx="17" cy="34" rx="5" ry="4" fill="#f0c97c" />
        <circle cx="15" cy="32" r="1.6" fill="#1d1d1f" />
        {AUGE(23, 26)}
      </g>
    ),
  },
  nashorn: {
    hoehe: 1.45, vb: "0 0 110 70",
    bild: (
      <g>
        {beine([42, 54, 76, 88], 46, 68, 11, "#8f8a85")}
        <ellipse cx="68" cy="38" rx="34" ry="20" fill="#a19b95" />
        <path d="M40 30 q-26 0 -30 22 l12 0 q10 -6 22 -4 Z" fill="#a19b95" />
        <path d="M12 46 l-4 -16 l10 12 Z" fill="#e9e1d1" />
        <path d="M22 38 l0 -10 l6 9 Z" fill="#e9e1d1" />
        <ellipse cx="38" cy="22" rx="3" ry="6" fill="#8f8a85" transform="rotate(-20 38 22)" />
        {AUGE(28, 36)}
      </g>
    ),
  },
  nilpferd: {
    hoehe: 1.3, vb: "0 0 110 64",
    bild: (
      <g>
        {beine([42, 54, 78, 90], 46, 62, 11, "#80717f")}
        <ellipse cx="70" cy="36" rx="36" ry="20" fill="#927f91" />
        <rect x="6" y="22" width="40" height="24" rx="12" fill="#927f91" />
        <ellipse cx="14" cy="38" rx="10" ry="8" fill="#a8949f" />
        <circle cx="12" cy="31" r="1.5" fill="#5a4b58" /><circle cx="18" cy="31" r="1.5" fill="#5a4b58" />
        <circle cx="36" cy="20" r="4" fill="#80717f" />
        {AUGE(30, 26)}
      </g>
    ),
  },
  flamingo: {
    hoehe: 1.8, vb: "0 0 70 110",
    bild: (
      <g>
        <line x1="40" y1="64" x2="40" y2="108" stroke="#e3779b" strokeWidth="2.5" />
        <path d="M44 64 l6 18 l-10 4" stroke="#e3779b" strokeWidth="2.5" fill="none" strokeLinejoin="round" />
        <ellipse cx="42" cy="56" rx="18" ry="11" fill="#f496b4" />
        <path d="M58 54 l10 -4 l-8 8 Z" fill="#e3779b" />
        <path d="M28 54 q-14 -14 -4 -30 q8 -12 -2 -18" stroke="#f496b4" strokeWidth="6" fill="none" strokeLinecap="round" />
        <circle cx="21" cy="7" r="6" fill="#f496b4" />
        <path d="M16 6 q-8 2 -8 10 l4 -2 q0 -4 5 -4 Z" fill="#2b2b2b" />
        {AUGE(22, 5, 1.3)}
      </g>
    ),
  },
  warzenschwein: {
    hoehe: 0.95, vb: "0 0 100 60",
    bild: (
      <g>
        {beine([38, 46, 66, 74], 40, 58, 6, "#7a5c47")}
        <ellipse cx="58" cy="32" rx="28" ry="14" fill="#8b6b55" />
        <path d="M86 28 l6 -18" stroke="#7a5c47" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M88 12 l6 -4" stroke="#3d2c22" strokeWidth="3" strokeLinecap="round" />
        <path d="M44 20 q10 -6 24 -2" stroke="#3d2c22" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M34 24 q-22 2 -26 16 l20 4 q8 -6 12 -10 Z" fill="#8b6b55" />
        <path d="M14 40 q-8 -4 -6 -12" stroke="#f1ead8" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="22" cy="34" r="2.5" fill="#6e523f" />
        {AUGE(24, 28)}
      </g>
    ),
  },
  erdmaennchen: {
    hoehe: 0.85, vb: "0 0 40 80",
    bild: (
      <g>
        <ellipse cx="22" cy="52" rx="11" ry="24" fill="#cfae7d" />
        <ellipse cx="22" cy="56" rx="6" ry="16" fill="#e7cfa3" />
        <path d="M30 70 q10 6 6 10" stroke="#b8956a" strokeWidth="4" fill="none" strokeLinecap="round" />
        <ellipse cx="18" cy="22" rx="10" ry="8" fill="#cfae7d" />
        <path d="M10 24 l-8 2 l8 2 Z" fill="#cfae7d" />
        <circle cx="3" cy="26" r="1.5" fill="#1d1d1f" />
        <ellipse cx="15" cy="21" rx="3" ry="2.5" fill="#5a4330" />
        <rect x="14" y="40" width="5" height="10" rx="2.5" fill="#b8956a" transform="rotate(20 16 45)" />
        <rect x="16" y="74" width="5" height="6" rx="2" fill="#b8956a" /><rect x="24" y="74" width="5" height="6" rx="2" fill="#b8956a" />
        {AUGE(15, 21, 1.2)}
      </g>
    ),
  },
  krokodil: {
    hoehe: 0.6, vb: "0 0 140 40",
    bild: (
      <g>
        {[[40, 28], [56, 30], [88, 28], [104, 30]].map(([x, y], i) => <rect key={i} x={x} y={y} width="8" height="10" rx="3" fill="#4f7a3c" />)}
        <path d="M2 24 q20 -10 50 -10 q50 0 70 4 q14 2 18 8 q-30 2 -60 4 q-40 2 -78 -6 Z" fill="#5f8a4a" />
        <path d="M2 24 q24 2 46 2" stroke="#3d5f2e" strokeWidth="1.5" fill="none" />
        {[8, 14, 20, 26, 32].map((x) => <path key={x} d={`M${x} 24 l2 3 l2 -3`} fill="#f4f1e8" />)}
        {[60, 70, 80, 90, 100].map((x) => <path key={x} d={`M${x} 15 l3 -4 l3 4`} fill="#4f7a3c" />)}
        <circle cx="34" cy="14" r="4" fill="#5f8a4a" />
        {AUGE(34, 13, 1.5)}
      </g>
    ),
  },
  antilope: {
    hoehe: 1.45, vb: "0 0 90 90",
    bild: (
      <g>
        {beine([38, 45, 64, 71], 58, 88, 4, "#b57c42")}
        <ellipse cx="56" cy="54" rx="22" ry="11" fill="#c98f4f" />
        <ellipse cx="56" cy="60" rx="18" ry="5" fill="#f3e2c4" />
        <path d="M76 50 q6 2 6 10" stroke="#b57c42" strokeWidth="2" fill="none" />
        <path d="M38 52 L26 28 L34 26 L46 48 Z" fill="#c98f4f" />
        <ellipse cx="24" cy="27" rx="9" ry="5.5" fill="#c98f4f" transform="rotate(-20 24 27)" />
        <path d="M28 22 q-2 -14 8 -20" stroke="#3d2c22" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M32 23 q0 -12 10 -16" stroke="#3d2c22" strokeWidth="2" fill="none" strokeLinecap="round" />
        {AUGE(22, 25, 1.4)}
      </g>
    ),
  },
};

export const SAFARI_ARTEN = Object.keys(SAFARI_TIERE);

// Wie schwer ein Tier ist, sieht man am TEMPO (Wunsch des Nutzers, 25.12.2026): `dauer` ist der Faktor auf
// die Zeit eines Rundgangs (gross = gemaechlich), `flucht` die Sekunden beim Weglaufen. `weit` (Strecke) ist
// bei allen gross genug, dass man die Bewegung sieht. KEIN dauerndes Wippen; nur der Flamingo pickt ab und zu.
export const SAFARI_GANG = {
  giraffe: { weit: 1.3, dauer: 1, flucht: 1.4 },
  elefant: { weit: 1.4, dauer: 1.3, flucht: 2 },
  zebra: { weit: 1.3, dauer: 0.6, flucht: 0.9 },
  loewe: { weit: 1.2, dauer: 0.8, flucht: 0.9 },
  nashorn: { weit: 1.2, dauer: 1.1, flucht: 1.5 },
  nilpferd: { weit: 1, dauer: 1.2, flucht: 1.9 },
  flamingo: { weit: 0.7, dauer: 1, flucht: 1.3, geste: "Picken", takt: 6 },
  warzenschwein: { weit: 1.1, dauer: 0.6, flucht: 0.8 },
  erdmaennchen: { weit: 0.8, dauer: 0.6, flucht: 0.6 },
  krokodil: { weit: 1, dauer: 1.4, flucht: 2.2 },
  antilope: { weit: 1.4, dauer: 0.5, flucht: 0.7 },
};

export function SafariTier({ art }) {
  const t = SAFARI_TIERE[art] || SAFARI_TIERE.zebra;
  const [, , w, h] = t.vb.split(" ").map(Number);
  return (
    <svg viewBox={t.vb} style={{ height: `${t.hoehe}em`, width: `${(t.hoehe * w) / h}em`, display: "block", overflow: "visible" }} aria-hidden="true">
      {t.bild}
    </svg>
  );
}
