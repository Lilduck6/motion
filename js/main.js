// Chef d'orchestre : une seule boucle. Le défilement natif (jamais détourné) est lissé ici, pas dans la page :
// c'est lui qui choisit la forme du cristal, la caméra, les mots géants et les textes.

import { situer, visibilites, bornes, borne } from './lib/parcours.js?v=1';
import { CHAPITRES } from './lib/chapitres.js?v=1';

const html = document.documentElement;
const body = document.body;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const debug = params.has('debug');

const etat = {
  calme: html.classList.contains('calme'),
  vw: innerWidth, vh: innerHeight,
};

const r3 = v => Math.round(v * 1000) / 1000;
const lisser = (v, cible, dt, k) => v + (cible - v) * (1 - Math.exp(-k * dt));
const memoire = new WeakMap();
/** Écrit une propriété CSS seulement si sa valeur change. */
function ecrire(el, prop, val) {
  let m = memoire.get(el);
  if (!m) memoire.set(el, (m = {}));
  if (m[prop] === val) return;
  m[prop] = val;
  el.style.setProperty(prop, val);
}
const hexVersSrgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const HALOS = CHAPITRES.map(c => ({ rvb: hexVersSrgb(c.lumiere.coeur), pos: c.halo ?? [50, 45] }));
const hexVersRvb = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));   // approximation linéaire de sRGB

// ———————————————————————————————————————————— grain de pellicule (généré, rien à télécharger)
(function grain() {
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const g = c.getContext('2d');
  const d = g.createImageData(160, 160);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.pow(Math.random(), 2.6) * 255; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  html.style.setProperty('--grain', `url(${c.toDataURL('image/png')})`);
})();

// ———————————————————————————————————————————— mots géants : une lettre par <span>
// data-etroit : lignes à utiliser sur écran étroit (« | » sépare les lignes) ; sinon les lignes du HTML.
const mots = $$('.mot');
const etroitMQ = matchMedia('(max-width: 899px)');
function construireMots() {
  for (const mot of mots) {
    if (!mot.dataset.large) mot.dataset.large = $$('.ligne', mot).map(l => l.textContent).join('|');
    const lignes = (etroitMQ.matches && mot.dataset.etroit ? mot.dataset.etroit : mot.dataset.large).split('|');
    mot.textContent = '';
    for (const texte of lignes) {
      const ligne = document.createElement('span');
      ligne.className = 'ligne';
      ligne.style.setProperty('--n', texte.length);
      [...texte].forEach((c, i) => {
        const s = document.createElement('span');
        s.className = 'lettre';
        s.style.setProperty('--i', i);
        s.textContent = c === ' ' ? ' ' : c;
        ligne.append(s);
      });
      mot.append(ligne);
    }
  }
}
construireMots();
etroitMQ.addEventListener('change', construireMots);

// ———————————————————————————————————————————— mesures
const articles = $$('.ch');
// accueil : le mot géant doit connaître la place prise en bas par le texte (elle dépend de la largeur et des polices)
const basAccueil = $('.ch__bas', articles[0]);
const veilleAccueil = new ResizeObserver(() => {
  if (basAccueil.offsetHeight) mots[0].style.setProperty('--accueil-bas', `${articles[0].offsetHeight - basAccueil.offsetTop}px`);
});
veilleAccueil.observe(articles[0]);
veilleAccueil.observe(basAccueil);
const spacers = $$('.parcours section');
const liensRail = $$('.rail a');
let tops = bornes(spacers.map(() => 1));
let scene = null;

function mesurer() {
  etat.vw = innerWidth;
  etat.vh = innerHeight;
  tops = bornes(spacers.map(s => s.getBoundingClientRect().height));
  scene?.redimensionner();
}

/** Défilement qui amène le chapitre k à l'écran (un peu après son début, pour que la scène soit posée). */
const cibleChapitre = k => (k === 0 ? 0 : Math.max(0, tops[k] + 0.3 * (tops[k + 1] - tops[k]) - etat.vh / 2));
function aller(k, instantane = false) {
  scrollTo({ top: cibleChapitre(k), behavior: etat.calme || instantane ? 'instant' : 'smooth' });
}
for (const a of $$('[data-aller]')) {
  a.addEventListener('click', e => { e.preventDefault(); aller(+a.dataset.aller); });
}
// un lien d'un chapitre caché reçoit le focus (lecteur d'écran, clavier) : on amène le chapitre
articles.forEach((art, k) => art.addEventListener('focusin', () => { if (!art.hasAttribute('data-actif')) aller(k, true); }));

// ———————————————————————————————————————————— interactions : pointeur, liste des projets, fiche
const souris = { x: 0, y: 0, cx: 0, cy: 0 };
addEventListener('pointermove', e => {
  souris.cx = (e.clientX / etat.vw) * 2 - 1;
  souris.cy = -((e.clientY / etat.vh) * 2 - 1);
}, { passive: true });

const survol = { rvb: null, force: 0, cible: null };
const rangs = $$('.rang');
for (const b of rangs) {
  const sur = () => { survol.cible = hexVersRvb(b.dataset.teinte); survol.rvb = survol.cible; };
  const hors = () => { survol.cible = null; };
  b.addEventListener('pointerenter', sur);
  b.addEventListener('pointerleave', hors);
  b.addEventListener('focus', sur);
  b.addEventListener('blur', hors);
}

const fiche = $('#fiche');
if (fiche && typeof fiche.showModal === 'function') {
  const dans = s => $(s, fiche);
  for (const b of rangs) {
    b.addEventListener('click', () => {
      const nom = $('.rang__nom', b).textContent;
      fiche.style.setProperty('--teinte', b.dataset.teinte);
      dans('.fiche__n').textContent = b.dataset.n;
      dans('.fiche__meta').textContent = `${b.dataset.type} · ${b.dataset.annee}`;
      dans('.fiche__titre').textContent = nom;
      dans('.fiche__texte').textContent = b.dataset.texte;
      dans('.fiche__demande').href = `mailto:alexdcrt23@gmail.com?subject=${encodeURIComponent(`Le film « ${nom} »`)}`;
      fiche.showModal();
    });
  }
  dans('.fiche__fermer').addEventListener('click', () => fiche.close());
  // un clic sur le fond (hors de la fiche) la referme
  fiche.addEventListener('click', e => { if (e.target === fiche) fiche.close(); });
}

// ———————————————————————————————————————————— boucle
let ys = scrollY, ysPrec = scrollY, energie = 0, tAbs = 0, dernier = performance.now();
let intro = etat.calme ? 1 : 0, introDebut = null;
let courantPrec = -1;
const gouv = { n: 0, somme: 0, fait: debug || params.get('qualite') === 'max' };

const dernierActif = new Map();
function majArticles(v, locals) {
  articles.forEach((a, k) => {
    const c = v[k];
    ecrire(a, '--v', r3(c.vis));
    ecrire(a, '--e', r3(c.e));
    ecrire(a, '--x', r3(c.x));
    const actif = c.vis > 0.4;
    if (actif !== dernierActif.get(a)) {
      dernierActif.set(a, actif);
      a.toggleAttribute('data-actif', actif);
      // seuls les liens d'un chapitre visible se parcourent au clavier
      for (const el of $$('a, button', a)) el.tabIndex = actif ? 0 : -1;
    }
  });
  mots.forEach((m, k) => {
    const c = v[k].mot;
    let e = c.e;
    if (k === 0 && intro < 1) e = Math.min(e, borne((intro - 0.1) / 0.55));
    ecrire(m, '--e', r3(e));
    ecrire(m, '--x', r3(c.x));
    ecrire(m, '--mv', c.vis > 0.003 || (k === 0 && intro < 1) ? 1 : 0);
    ecrire(m, '--dx', etat.calme ? 0 : r3((locals[k] - 0.5) * 7));
  });
}

/** Une image : tout le calcul. Une erreur ponctuelle ne doit jamais arrêter l'animation (voir `boucle`). */
function image(now) {
  const brut = (now - dernier) / 1000;
  const dt = Math.min(0.05, brut || 0.016);
  dernier = now;
  tAbs += dt;

  // défilement lissé (la page défile normalement ; ce qu'on lisse, c'est la caméra et les textes)
  // fenêtre de taille nulle (onglet ouvert en arrière-plan) ou redimensionnée sans événement : on remesure, sans rien calculer d'invalide
  if (innerWidth !== etat.vw || innerHeight !== etat.vh) mesurer();
  if (etat.vh < 50 || tops[tops.length - 1] < etat.vh) return;
  const y = scrollY;
  ys = etat.calme ? y : lisser(ys, y, dt, 7.5);
  if (Math.abs(ys - y) < 0.2) ys = y;
  energie = etat.calme ? 0 : lisser(energie, Math.min(1.3, (Math.abs(ys - ysPrec) / Math.max(dt, 1e-3)) / (etat.vh * 1.6)), dt, 4);
  ysPrec = ys;
  souris.x = etat.calme ? 0 : lisser(souris.x, souris.cx, dt, 3.2);
  souris.y = etat.calme ? 0 : lisser(souris.y, souris.cy, dt, 3.2);
  if (introDebut != null && intro < 1) intro = borne((now - introDebut) / 3200);
  survol.force = lisser(survol.force, survol.cible ? 1 : 0, dt, 5);

  let s = situer(ys, etat.vh, tops);
  let v = visibilites(ys, etat.vh, tops);
  if (etat.calme) {                                  // mouvement réduit : un état par chapitre, sans glissement
    const k = s.courant;
    s = { ...s, i: k, t: 0, pos: k, locals: s.locals.map(() => 0.5) };
    v = v.map((c, j) => { const on = j === k ? 1 : 0; return { vis: on, e: on, x: 0, mot: { vis: on, e: on, x: 0 } }; });
  }
  majArticles(v, s.locals);
  // le voile du bas protège les textes posés en bas ; la liste des projets, en haut, le laisse tomber
  let poids = 0, voile = 0;
  v.forEach((c, k) => { poids += c.vis; voile += c.vis * (k === 4 ? 0.1 : 0.9); });
  ecrire(html, '--voile-bas', r3(poids > 0.01 ? voile / poids : 0.9));

  // le halo de lumière derrière le cristal prend la couleur de son cœur
  {
    const A = HALOS[s.i], B = HALOS[Math.min(s.i + 1, HALOS.length - 1)], k = s.t;
    const c = A.rvb.map((v, q) => Math.round(v + (B.rvb[q] - v) * k));
    ecrire(html, '--halo', `rgb(${c[0]} ${c[1]} ${c[2]})`);
    ecrire(html, '--halo-x', `${r3(A.pos[0] + (B.pos[0] - A.pos[0]) * k)}%`);
    ecrire(html, '--halo-y', `${r3(A.pos[1] + (B.pos[1] - A.pos[1]) * k)}%`);
  }

  if (s.courant !== courantPrec) {
    courantPrec = s.courant;
    liensRail.forEach((a, k) => a.setAttribute('aria-current', String(k === s.courant)));
  }

  if (scene) {
    scene.rendre(dt, tAbs, { i: s.i, t: s.t, locals: s.locals, pos: s.pos, souris, energie, survol, intro });
    // machine qui peine : on allège (une seule fois, après l'assemblage)
    if (!gouv.fait && intro >= 1) {
      gouv.n++;
      if (gouv.n > 20) gouv.somme += brut;
      if (gouv.n === 110) { gouv.fait = true; if (gouv.somme / 90 > 0.03) scene.basseQualite(); }
    }
  }
}

let erreurSignalee = false;
function boucle(now) {
  try { image(now); } catch (e) { if (!erreurSignalee) { erreurSignalee = true; console.error('Image ignorée :', e); } }
  requestAnimationFrame(boucle);
}

// ———————————————————————————————————————————— démarrage : polices, puis scène 3D (si le navigateur suit)
const delai = ms => new Promise(r => setTimeout(r, ms));

async function demarrer() {
  await Promise.race([document.fonts?.ready ?? Promise.resolve(), delai(3000)]);
  let webgl = false;
  try { webgl = !!document.createElement('canvas').getContext('webgl2'); } catch {}
  if (webgl) {
    try {
      const m = await Promise.race([import('./scene.js?v=1'), delai(15000).then(() => { throw new Error('délai dépassé'); })]);
      scene = m.creerScene({ canvas: $('.webgl'), mobile: matchMedia('(max-width: 899px)').matches, calme: etat.calme });
    } catch (e) {
      console.warn('Scène 3D indisponible :', e);
    }
  }
  if (!scene) html.classList.add('sans-3d');
  mesurer();
  body.classList.remove('charge');
  introDebut = performance.now();
}

if (debug) {
  window.__motion = {
    /** Pose immédiatement le défilement y (px) et supprime tout lissage : captures déterministes. */
    aller(y) { scrollTo({ top: y, behavior: 'instant' }); ys = ysPrec = y; energie = 0; intro = 1; },
    tops: () => tops,
    cible: cibleChapitre,
    infos: () => scene?.infos(),
    get scene() { return scene; },
    etat,
  };
}

addEventListener('resize', mesurer);
addEventListener('load', mesurer);
document.fonts?.ready.then(mesurer);
mesurer();
requestAnimationFrame(boucle);
demarrer();
