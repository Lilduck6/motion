// Contrôle de qualité dans Brave sans tête. Usage : node tools/verifier.mjs [mobile] [rapide]
// Mesure (rien n'est « supposé ») : contraste WCAG au PIRE CAS pixel par pixel derrière chaque texte (calque de textes masqué,
// 98ᵉ centile de luminance de la zone), cibles tactiles ≥ 44 px, navigation (rail, aria-current, data-actif, tabindex),
// débordement horizontal, mouvement réduit, repli sans WebGL et sans JavaScript, erreurs console.

import { inflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lancerNavigateur, ouvrirPage, servir, pause, portLibre } from './cdp.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SORTIE = join(RACINE, 'tools', '.verif');
const PORT = await portLibre();
const mobile = process.argv.includes('mobile');
const rapide = process.argv.includes('rapide');
mkdirSync(SORTIE, { recursive: true });

// ——— décodage PNG minimal (8 bits, RGB ou RGBA, sans entrelacement) — ce que produit Chrome
function decoderPng(buf) {
  let o = 8, w = 0, h = 0, type = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), nom = buf.toString('ascii', o + 4, o + 8), data = buf.subarray(o + 8, o + 8 + len);
    if (nom === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]; }
    if (nom === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(w * h * bpp);
  const stride = w * bpp;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      let r = v;
      if (f === 1) r = v + a; else if (f === 2) r = v + b; else if (f === 3) r = v + ((a + b) >> 1);
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      out[y * stride + x] = r & 255;
    }
  }
  return { w, h, bpp, px: out };
}

const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contraste = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
const analyser = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; };

/** Pire fond derrière la zone : le pixel au 98ᵉ centile de luminance. */
function pireFond(img, r) {
  const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(img.w, Math.ceil(r.x + r.w)), y1 = Math.min(img.h, Math.ceil(r.y + r.h));
  const lst = [];
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
    const i = (y * img.w + x) * img.bpp;
    const c = [img.px[i], img.px[i + 1], img.px[i + 2]];
    lst.push([lum(c), c]);
  }
  if (!lst.length) return null;
  lst.sort((a, b) => a[0] - b[0]);
  return lst[Math.min(lst.length - 1, Math.floor(lst.length * 0.98))][1];
}

const serveur = await servir(RACINE, PORT, ['node', ['tools/serveur.mjs', String(PORT)]]);
const nav = await lancerNavigateur({ port: await portLibre() });
const verdicts = [];
const ok = (nom, cond, detail = '') => { verdicts.push(cond); console.log(`${cond ? 'OK ' : 'KO '} ${nom}${detail ? ' — ' + detail : ''}`); };
const url = `http://127.0.0.1:${PORT}/motion/?debug&qualite=max`;

async function ouvrir({ largeur, hauteur, mobile: m, calme = false, scripts = true, sansWebgl = false }) {
  const page = await ouvrirPage(nav.port);
  await page.envoyer('Emulation.setDeviceMetricsOverride', { width: largeur, height: hauteur, deviceScaleFactor: 1, mobile: m });
  if (calme) await page.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  if (sansWebgl) await page.envoyer('Page.addScriptToEvaluateOnNewDocument', { source: "const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...r) { return /webgl/.test(t) ? null : g.call(this, t, ...r); };" });
  if (!scripts) await page.envoyer('Emulation.setScriptExecutionDisabled', { value: true });
  await page.aller(url);
  if (scripts) await page.attendre("!!window.__motion && !document.body.classList.contains('charge')", 60000);
  return page;
}

const SELECTEURS = [
  '.ch[data-actif] .lead', '.ch[data-actif] .enonce', '.ch[data-actif] .etiquette', '.ch[data-actif] .ch__faits li',
  '.ch[data-actif] .rang__nom', '.ch[data-actif] .rang__type', '.ch[data-actif] .rang__n', '.ch[data-actif] .rang__tag',
  '.ch[data-actif] .courriel', '.ch[data-actif] .bouton--ligne', '.entete .logo', '.entete__dispo', '.entete .bouton', '.rail__n',
];

try {
  const [L, H] = mobile ? [390, 844] : [1440, 900];

  // ——————————————————————————————— 1 · navigation, accessibilité, cibles tactiles
  let page = await ouvrir({ largeur: L, hauteur: H, mobile });
  await pause(2500);
  ok('3D chargée', await page.evaluer('!!__motion.scene'));
  ok('aucun débordement horizontal', !(await page.evaluer('document.scrollingElement.scrollWidth > innerWidth')));
  ok('un seul <h1> ; les chapitres suivants sont des <h2>', (await page.evaluer("document.querySelectorAll('h1').length")) === 1 && (await page.evaluer("document.querySelectorAll('h2').length")) === 5);
  ok('canvas et calques décoratifs masqués aux lecteurs d’écran', await page.evaluer("['.webgl', '.plan--mots', '.voile', '.grain', '.parcours'].every(s => document.querySelector(s).getAttribute('aria-hidden') === 'true')"));

  const tops = await page.evaluer('__motion.tops()');
  const n = tops.length - 1;
  const lecture = () => page.evaluer(`({
    actifs: [...document.querySelectorAll('.ch')].map((a, k) => a.hasAttribute('data-actif') ? k : -1).filter(k => k >= 0),
    courant: [...document.querySelectorAll('.rail a')].findIndex(a => a.getAttribute('aria-current') === 'true'),
    tabs: [...document.querySelectorAll('.ch')].map(a => { const l = [...a.querySelectorAll('a, button')]; return { n: l.length, cache: l.every(el => el.tabIndex === -1) }; }),
  })`);
  for (let k = 0; k < n; k++) {
    await page.evaluer(`__motion.aller(${Math.round(k === 0 ? 0 : Math.max(0, tops[k] + 0.3 * (tops[k + 1] - tops[k]) - H / 2))})`);
    await pause(1400);
    const s = await lecture();
    const bon = s.actifs.length === 1 && s.actifs[0] === k && (mobile || s.courant === k) && s.tabs.every((t, j) => (j === k ? t.n === 0 || !t.cache : t.cache));
    ok(`chapitre ${k} : un seul texte actif, rail à jour, liens des autres chapitres hors tabulation`, bon, JSON.stringify({ actifs: s.actifs, courant: s.courant }));
  }

  // clic sur le rail (bureau) ou sur le bouton « Voir les projets »
  await page.evaluer('__motion.aller(0)');
  await pause(1200);
  await page.evaluer("document.querySelector('[data-aller=\"4\"]').click()");
  await page.attendre('Math.abs(scrollY - __motion.cible(4)) < 3', 15000).catch(() => {});
  await pause(1600);
  const apresClic = await lecture();
  ok('un clic sur « Voir les projets » amène le chapitre 4', apresClic.actifs.length === 1 && apresClic.actifs[0] === 4, JSON.stringify(apresClic.actifs));

  // cibles tactiles : tout élément interactif visible mesure au moins 44 × 44 px
  const trop = await page.evaluer(`[...document.querySelectorAll('a, button')].filter(el => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false;
    const ch = el.closest('.ch'); if (ch && !ch.hasAttribute('data-actif')) return false;
    return r.height < 43.5 || r.width < 43.5;
  }).map(el => (el.className || el.tagName) + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height))`);
  ok('cibles tactiles ≥ 44 px', trop.length === 0, trop.join(' | '));

  // focus clavier visible : un vrai Tab (événement d'entrée du navigateur), puis lecture du contour de l'élément focalisé
  await page.evaluer('__motion.aller(0)');
  await pause(1000);
  await page.evaluer('document.activeElement && document.activeElement.blur()');
  const touche = type => page.envoyer('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  const visites = [];
  for (let t = 0; t < 4; t++) {
    await touche('rawKeyDown'); await touche('keyUp');
    await pause(150);
    visites.push(await page.evaluer(`(() => { const a = document.activeElement; if (!a || a === document.body) return 'corps'; const cs = getComputedStyle(a); return (a.className || a.tagName) + ' | ' + cs.outlineStyle + ' ' + cs.outlineWidth; })()`));
  }
  ok('focus clavier visible : chaque Tab fait apparaître un contour', visites.every(v => /solid|auto/.test(v) && !/ 0px/.test(v)), visites.join(' ; '));
  ok('le clavier ne sort jamais du chapitre visible (aucun focus sur un lien caché)', !visites.some(v => /corps/.test(v)), visites.join(' ; '));

  // ——————————————————————————————— 2 · contraste WCAG au pire cas, pour chaque chapitre
  if (!rapide) {
    const pires = [];
    for (let k = 0; k < n; k++) {
      await page.evaluer(`__motion.aller(${Math.round(k === 0 ? 0 : Math.max(0, tops[k] + 0.3 * (tops[k + 1] - tops[k]) - H / 2))})`);
      await pause(2400);
      const items = await page.evaluer(`(() => {
        const sel = ${JSON.stringify(SELECTEURS)};
        const res = [];
        for (const s of sel) for (const el of document.querySelectorAll(s)) {
          const cs = getComputedStyle(el);
          const rg = document.createRange(); rg.selectNodeContents(el);
          const r = rg.getBoundingClientRect();
          if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight || cs.visibility === 'hidden') continue;
          let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
          if (op < 0.5) continue;
          const bg = cs.backgroundColor;
          res.push({ s, texte: el.textContent.trim().slice(0, 28), x: r.x, y: r.y, w: r.width, h: r.height, couleur: cs.color, bg, taille: parseFloat(cs.fontSize), poids: +cs.fontWeight, op });
        }
        return res;
      })()`);
      await page.evaluer("(() => { const st = document.createElement('style'); st.id = 'masque'; st.textContent = '.plan--textes, .entete, .rail { visibility: hidden !important }'; document.head.append(st); })()");
      await pause(250);
      const img = decoderPng(await page.capture());
      await page.evaluer("document.getElementById('masque').remove()");
      let pire = { c: 99 };
      for (const it of items) {
        const couleur = analyser(it.couleur);
        const fond = analyser(it.bg);
        const sur = fond && fond[3] > 0.9 ? fond.slice(0, 3) : pireFond(img, it);
        if (!sur || !couleur) continue;
        const a = couleur[3] * it.op;
        const eff = couleur.slice(0, 3).map((v, i) => v * a + sur[i] * (1 - a));
        const c = contraste(eff, sur);
        const grand = it.taille >= 24 || (it.taille >= 18.66 && it.poids >= 700);
        const seuil = grand ? 3 : 4.5;
        if (c / seuil < pire.c / (pire.seuil ?? 4.5)) pire = { c, seuil, texte: it.texte, s: it.s, taille: it.taille };
        if (c < seuil) console.log(`   ✗ chapitre ${k} : ${it.s} « ${it.texte} » ${c.toFixed(2)}:1 (seuil ${seuil}) sur fond ${sur.join(',')}`);
      }
      pires.push(pire);
      ok(`chapitre ${k} : contraste AA au pire cas (${items.length} textes mesurés)`, pire.c >= pire.seuil, `pire ${pire.c.toFixed(2)}:1 — ${pire.s} « ${pire.texte} » (seuil ${pire.seuil})`);
    }
  }
  ok('aucune erreur console (navigation, contraste)', page.erreurs.length === 0, page.erreurs.join(' | '));
  page.fermer();

  // ——————————————————————————————— accueil et contact : le mot géant tient entre l'en-tête et le texte du bas, y compris sur écran court
  page = await ouvrir({ largeur: L, hauteur: H, mobile });
  await pause(4000);
  const TAILLES = [[320, 568], [360, 640], [375, 667], [390, 844], [405, 600], [405, 720], [768, 1024], [844, 390], [1024, 600], [1280, 720], [1440, 900], [1920, 1080]];
  // [chapitre, nom, premier élément du texte du bas]
  const ECRANS = [[0, 'accueil', '#h-0'], [5, 'contact', '.ch--5 .etiquette']];
  const fautes = new Map(ECRANS.map(([k]) => [k, []]));
  for (const [l, h] of TAILLES) {
    await page.envoyer('Emulation.setDeviceMetricsOverride', { width: l, height: h, deviceScaleFactor: 1, mobile: false });
    await pause(500);
    for (const [k, , texte] of ECRANS) {
      await page.evaluer(`__motion.aller(__motion.cible(${k}))`);
      await pause(700);
      const r = await page.evaluer(`(() => {
        const boite = s => document.querySelector(s).getBoundingClientRect();
        const lettres = [...document.querySelectorAll('.mot--${k} .lettre')].map(e => e.getBoundingClientRect());
        const croise = (a, b) => a.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        return {
          texte: Math.round(boite('${texte}').top - Math.max(...lettres.map(x => x.bottom))),
          entete: Math.round(Math.min(...lettres.map(x => x.top)) - boite('.entete').bottom),
          flancs: [...document.querySelectorAll('.flanc')].some(f => lettres.some(x => croise(f.getBoundingClientRect(), x))),
        };
      })()`);
      if (r.texte < 0 || r.entete < 0 || r.flancs) fautes.get(k).push(`${l}x${h} ${JSON.stringify(r)}`);
    }
  }
  for (const [k, nom] of ECRANS) {
    ok(`${nom} : le mot géant ne chevauche ni le texte du bas, ni l’en-tête, ni les petits textes (${TAILLES.length} tailles)`, fautes.get(k).length === 0, fautes.get(k).join(' | '));
  }
  ok('aucune erreur console (tailles d’écran)', page.erreurs.length === 0, page.erreurs.join(' | '));
  page.fermer();

  // ——————————————————————————————— 3 · mouvement réduit : un seul chapitre lisible à la fois, sans glissement
  page = await ouvrir({ largeur: L, hauteur: H, mobile, calme: true });
  await pause(1500);
  let bonCalme = true, detailCalme = '';
  for (let k = 0; k < n; k += 1) {
    await page.evaluer(`__motion.aller(${Math.round(k === 0 ? 0 : Math.max(0, tops[k] + 0.55 * (tops[k + 1] - tops[k]) - H / 2))})`);
    await pause(700);
    const r = await page.evaluer(`[...document.querySelectorAll('.ch')].map(a => +getComputedStyle(a).opacity)`);
    const lisibles = r.map((o, j) => [o, j]).filter(([o]) => o > 0.5).map(([, j]) => j);
    if (lisibles.length !== 1 || lisibles[0] !== k) { bonCalme = false; detailCalme += ` k=${k}:${JSON.stringify(r)}`; }
  }
  ok('mouvement réduit : un seul texte lisible par chapitre, aucun entre-deux', bonCalme, detailCalme);
  ok('mouvement réduit : grain et animations coupés', await page.evaluer("getComputedStyle(document.querySelector('.grain')).display === 'none'"));
  ok('aucune erreur console (mouvement réduit)', page.erreurs.length === 0, page.erreurs.join(' | '));
  page.fermer();

  // ——————————————————————————————— 4 · sans WebGL : le site reste complet et lisible
  page = await ouvrir({ largeur: L, hauteur: H, mobile, sansWebgl: true });
  await pause(1500);
  const sans = await page.evaluer(`({ classe: document.documentElement.classList.contains('sans-3d'), charge: document.body.classList.contains('charge'), scene: !!__motion.scene, ch0: +getComputedStyle(document.querySelector('.ch--0')).opacity })`);
  ok('sans WebGL : le chargeur disparaît et le texte reste lisible', sans.classe && !sans.charge && !sans.scene && sans.ch0 > 0.9, JSON.stringify(sans));
  await page.evaluer(`__motion.aller(${Math.round(tops[4] + 0.3 * (tops[5] - tops[4]) - H / 2)})`);
  await pause(900);
  ok('sans WebGL : le défilement fonctionne toujours (liste des projets visible)', (await page.evaluer("+getComputedStyle(document.querySelector('.ch--4')).opacity")) > 0.9);
  ok('aucune erreur console (sans WebGL)', page.erreurs.length === 0, page.erreurs.join(' | '));
  page.fermer();

  // ——————————————————————————————— 5 · sans JavaScript : tout le contenu se lit à la suite
  page = await ouvrir({ largeur: L, hauteur: H, mobile, scripts: false });
  await pause(800);
  const sansJs = await page.evaluer(`({ tous: [...document.querySelectorAll('.ch')].every(a => +getComputedStyle(a).opacity === 1 && getComputedStyle(a).position === 'relative'), chargeur: getComputedStyle(document.querySelector('.chargeur')).display, liens: document.querySelectorAll('.rang').length })`);
  ok('sans JavaScript : chapitres lisibles à la suite, chargeur masqué', sansJs.tous && sansJs.chargeur === 'none' && sansJs.liens === 6, JSON.stringify(sansJs));
  writeFileSync(join(SORTIE, `${mobile ? 'mobile' : 'bureau'}-sans-js.png`), await page.capture());
  page.fermer();
} finally {
  await nav.fermer();
  serveur.arreter();
}
console.log(`\n${verdicts.filter(Boolean).length}/${verdicts.length} contrôles réussis`);
process.exit(verdicts.every(Boolean) ? 0 : 1);
