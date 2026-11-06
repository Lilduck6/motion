// Le cristal : N éclats (prismes à pointe hexagonale) qui rayonnent depuis un cœur lumineux.
// Chaque « forme » donne, pour chaque éclat, une direction (vecteur unitaire), une longueur, un rayon et un roulis.
// Module pur (aucune dépendance) : testé par tests/cristal.test.mjs.

export const N_ECLATS = 30;

/** Hasard déterministe dans [0, 1[ : le même cristal à chaque chargement. */
export const hasard = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const borne = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lisse = t => t * t * (3 - 2 * t);
export const mixer = (a, b, k) => a + (b - a) * k;

const ANGLE_D_OR = Math.PI * (3 - Math.sqrt(5));
const normer = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

/** Point i sur une sphère (spirale de Fibonacci), légèrement secoué pour que ça ne ressemble pas à une grille. */
function sphere(i, n, secousse, graine) {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const a = i * ANGLE_D_OR;
  return normer(
    Math.cos(a) * r + (hasard(i * 3 + graine) - 0.5) * secousse,
    y + (hasard(i * 3 + graine + 1) - 0.5) * secousse,
    Math.sin(a) * r + (hasard(i * 3 + graine + 2) - 0.5) * secousse,
  );
}

/** Tourne un vecteur autour de l'axe X (angle en radians). */
const autourX = ([x, y, z], a) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];

export function tampon(n = N_ECLATS) {
  return { dir: new Float32Array(n * 3), len: new Float32Array(n), rad: new Float32Array(n), roll: new Float32Array(n) };
}

/** Les formes. Chacune remplit un tampon : dir (n×3), len, rad, roll. */
export const FORMES = {
  // L'oursin de cristal de l'accueil : éclats de toutes longueurs dans toutes les directions.
  floraison(n, o) {
    for (let i = 0; i < n; i++) {
      const d = sphere(i, n, 0.34, 11);
      const h = hasard(i * 5 + 1);
      o.dir.set(d, i * 3);
      o.len[i] = 0.8 + 1.15 * h * h + 0.25 * Math.abs(d[1]);
      o.rad[i] = 0.1 + 0.075 * hasard(i * 7 + 2);
      o.roll[i] = hasard(i * 11 + 3) * 6.283;
    }
  },
  // La gemme : éclats courts et trapus, serrés les uns contre les autres.
  gemme(n, o) {
    for (let i = 0; i < n; i++) {
      const d = sphere(i, n, 0.16, 29);
      o.dir.set(d, i * 3);
      o.len[i] = 0.52 + 0.3 * hasard(i * 5 + 4);
      o.rad[i] = 0.2 + 0.07 * hasard(i * 7 + 5);
      o.roll[i] = hasard(i * 11 + 6) * 6.283;
    }
  },
  // La couronne : un anneau incliné d'éclats dont la longueur ondule comme un égaliseur.
  couronne(n, o) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283;
      const d = autourX(normer(Math.cos(a), 0.12 * Math.sin(2 * a + 1), Math.sin(a)), 1.05);
      o.dir.set(d, i * 3);
      const onde = 0.5 + 0.5 * Math.sin(3 * a + 0.6);
      o.len[i] = 0.55 + 1.7 * onde * onde + 0.2 * hasard(i * 5 + 7);
      o.rad[i] = 0.1 + 0.05 * hasard(i * 7 + 8);
      o.roll[i] = hasard(i * 11 + 9) * 6.283;
    }
  },
  // L'éclat : des aiguilles longues et fines, comme un feu d'artifice figé.
  eclat(n, o) {
    for (let i = 0; i < n; i++) {
      const d = sphere(i, n, 0.5, 41);
      const h = hasard(i * 5 + 10);
      o.dir.set(d, i * 3);
      o.len[i] = 1.5 + 1.9 * h;
      o.rad[i] = 0.055 + 0.04 * hasard(i * 7 + 11);
      o.roll[i] = hasard(i * 11 + 12) * 6.283;
    }
  },
  // La rosace : un anneau face à nous, longs et courts en alternance : un diaphragme d'objectif.
  rosace(n, o) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283;
      const d = normer(Math.cos(a), Math.sin(a), 0.22 * Math.sin(5 * a));
      o.dir.set(d, i * 3);
      o.len[i] = (i % 2 ? 0.95 : 1.55) + 0.1 * hasard(i * 5 + 13);
      o.rad[i] = 0.12 + 0.03 * hasard(i * 7 + 14);
      o.roll[i] = (i / n) * 6.283;
    }
  },
};

const memo = new Map();
/** Forme `nom` (calculée une fois, jamais modifiée). */
export function forme(nom, n = N_ECLATS) {
  const cle = `${nom}:${n}`;
  if (!memo.has(cle)) {
    const o = tampon(n);
    if (!FORMES[nom]) throw new Error(`forme inconnue : ${nom}`);
    FORMES[nom](n, o);
    memo.set(cle, o);
  }
  return memo.get(cle);
}

/**
 * Mélange de deux formes (k de 0 à 1), éclat par éclat et en cascade : chaque éclat a son propre rang,
 * donc la transformation ondule au lieu de basculer d'un bloc. `cascade` = part du mélange consacrée au décalage.
 */
export function melanger(A, B, k, cascade, o) {
  const n = A.len.length;
  for (let i = 0; i < n; i++) {
    const rang = hasard(i * 13 + 7);
    const q = lisse(borne((k * (1 + cascade) - rang * cascade)));
    const ax = A.dir[i * 3], ay = A.dir[i * 3 + 1], az = A.dir[i * 3 + 2];
    const bx = B.dir[i * 3], by = B.dir[i * 3 + 1], bz = B.dir[i * 3 + 2];
    const d = normer(mixer(ax, bx, q), mixer(ay, by, q), mixer(az, bz, q));
    o.dir[i * 3] = d[0]; o.dir[i * 3 + 1] = d[1]; o.dir[i * 3 + 2] = d[2];
    o.len[i] = mixer(A.len[i], B.len[i], q);
    o.rad[i] = mixer(A.rad[i], B.rad[i], q);
    o.roll[i] = mixer(A.roll[i], B.roll[i], q);
  }
  return o;
}
