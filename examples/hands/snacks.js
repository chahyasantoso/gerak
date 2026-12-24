export const MENU = [
  { name: "Onde-onde", price: "Rp 2.500", kind: "bola" },
  { name: "Pisang goreng", price: "Rp 3.000", kind: "pisang" },
  { name: "Tahu isi", price: "Rp 2.500", kind: "tahu" },
  { name: "Cabe rawit", price: "Free with any two", kind: "cabe" },
  { name: "Onde-onde besar", price: "Rp 5.000", kind: "bola" },
];

export const QUEUE = [
  { who: "Sari", what: "3 tahu isi" },
  { who: "Bima", what: "5 pisang goreng" },
  { who: "Wati", what: "2 onde-onde" },
  { who: "Joko", what: "10 of everything" },
  { who: "Rani", what: "1 tahu, much cabe" },
];

const seeds = [
  [34, 30, 20],
  [52, 24, -30],
  [68, 36, 40],
  [26, 48, 70],
  [46, 44, 10],
  [64, 54, -20],
  [36, 64, -50],
  [54, 70, 30],
  [74, 66, 60],
  [24, 66, 10],
  [44, 82, 80],
  [80, 48, 0],
];

/** Drawings lit from the top left: a base, the shade on it, and a light edge. */
const DRAWINGS = {
  bola: `<ellipse cx="52" cy="94" rx="34" ry="5" fill="#0003"/>
    <circle cx="50" cy="51" r="42" fill="#d98a2b"/>
    <path d="M88 33a42 42 0 1 1-71 45c26 14 62 2 71-45z" fill="#b5651a"/>
    <path d="M18 40a34 34 0 0 1 30-24" fill="none" stroke="#f6c777" stroke-width="5" stroke-linecap="round"/>
    ${seeds.map(([x, y, turn]) => `<ellipse cx="${x}" cy="${y}" rx="4.6" ry="2.6" fill="#fff0cf" transform="rotate(${turn} ${x} ${y})"/>`).join("")}`,
  pisang: `<path d="M12 90h74l-6 6H20z" fill="#0003"/>
    <path d="M44 4c8 0 12 6 14 14l30 62c5 11-6 15-12 9-5 7-13 6-16-1-5 8-14 7-17-1-4 7-14 7-17-1-6 7-19 1-14-10l20-58C33 10 37 4 44 4z" fill="#e9a734"/>
    <path d="M58 18l30 62c5 11-6 15-12 9L52 22zM46 30l14 58c-5 8-14 7-17-1z" fill="#c47d1c"/>
    <path d="M36 22L18 74M46 14l-6 22" fill="none" stroke="#ffd98a" stroke-width="5" stroke-linecap="round"/>`,
  tahu: `<path d="M12 84l40 14 40-16-4-6z" fill="#0003"/>
    <path d="M8 30L50 14l42 14-40 18z" fill="#f2b950"/>
    <path d="M8 30l44 16v48L10 76z" fill="#d6902f"/>
    <path d="M92 28L52 46v48l38-18z" fill="#ad6a1c"/>
    <path d="M22 44l16 6v14l-16-6z" fill="#fff3d6"/>
    <path d="M25 48l10 4M26 54l9 3" stroke="#3f9b3a" stroke-width="4" stroke-linecap="round"/>
    <path d="M12 31l38-14" stroke="#ffe2a3" stroke-width="4" stroke-linecap="round"/>`,
  cabe: `<path d="M22 88c20 8 46 2 62-18l2 6C70 98 40 100 22 92z" fill="#0003"/>
    <path d="M22 16c18-6 32 6 34 22 2 20 12 32 34 40-26 14-62 6-70-26-3-12-6-24 2-36z" fill="#4fb52f"/>
    <path d="M20 52c8 32 44 40 70 26-34 4-54-10-58-44z" fill="#2f8a1f"/>
    <path d="M30 24c8 2 12 8 14 18" fill="none" stroke="#b5ec7c" stroke-width="5" stroke-linecap="round"/>
    <path d="M24 18C20 12 18 8 10 4" fill="none" stroke="#2f6b1a" stroke-width="7" stroke-linecap="round"/>`,
};

/** A drawing of a snack; the words around it name it. */
export function snack(kind) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = DRAWINGS[kind];
  return svg;
}
