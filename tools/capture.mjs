// Captures dans un vrai navigateur sans tête (Brave, profil temporaire). Captures dans tools/.verif/.
// Usage : node tools/capture.mjs [mobile] [calme] [ch=0,1,…] [loc=0.3] [tr=1,2,…] [y=px,…] [attente=1400] [intro] [survol=N] [fiche=N]
//   ch  : chapitres, à l'avancement `loc` (défaut 0.3) ; tr : milieu de la transition vers ce chapitre ; y : défilement exact.
//   intro : photographie l'ouverture (assemblage du cristal) à intervalles réguliers.
//   taille=LxH : taille de la fenêtre (défaut 1440x900, ou 390x844 avec « mobile »).
//   survol=N : amène le chapitre 4 et survole le N-ième projet ; fiche=N : ouvre la fiche du N-ième projet.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lancerNavigateur, ouvrirPage, servir, pause, portLibre } from './cdp.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SORTIE = join(RACINE, 'tools', '.verif');
const PORT = await portLibre();
const args = process.argv.slice(2);
const val = (nom, defaut) => args.find(a => a.startsWith(`${nom}=`))?.slice(nom.length + 1) ?? defaut;
const mobile = args.includes('mobile');
const calme = args.includes('calme');
const loc = Number(val('loc', 0.3));
const attente = Number(val('attente', 1400));
const liste = nom => val(nom, '').split(',').filter(Boolean).map(Number);
let chs = liste('ch');
const trs = liste('tr');
const ys = liste('y');
const ouverture = args.includes('intro');
const survol = val('survol', null);
const fiche = val('fiche', null);
if (!chs.length && !trs.length && !ys.length && !ouverture && survol == null && fiche == null) chs = [0, 1, 2, 3, 4, 5];
mkdirSync(SORTIE, { recursive: true });

const serveur = await servir(RACINE, PORT, ['node', ['tools/serveur.mjs', String(PORT)]]);
const nav = await lancerNavigateur({ port: await portLibre() });
const page = await ouvrirPage(nav.port);
try {
  const taille = val('taille', null);
  const [L, H] = taille ? taille.split('x').map(Number) : mobile ? [390, 844] : [1440, 900];
  await page.envoyer('Emulation.setDeviceMetricsOverride', { width: L, height: H, deviceScaleFactor: 1, mobile });
  if (calme) await page.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.aller(`http://127.0.0.1:${PORT}/motion/?debug&qualite=max`);
  await page.attendre("!!window.__motion && !document.body.classList.contains('charge')", 60000);
  if (!ouverture) await pause(3500);
  const suffixe = `${taille ?? (mobile ? 'mobile' : 'bureau')}${calme ? '-calme' : ''}`;
  const tops = await page.evaluer('__motion.tops()');
  const vh = await page.evaluer('innerHeight');
  console.log(`page : ${Math.round(tops.at(-1))}px · 3D : ${await page.evaluer('!!__motion.scene')} · ${JSON.stringify(await page.evaluer('__motion.infos()'))}`);
  if (ouverture) {
    const t0 = Date.now();
    for (const d of [200, 800, 1500, 2300, 3300]) {
      await pause(Math.max(0, d - (Date.now() - t0)));
      writeFileSync(join(SORTIE, `${suffixe}-intro-${d}.png`), await page.capture());
      console.log(`capturé ${suffixe}-intro-${d} (réel ${Date.now() - t0} ms)`);
    }
  }
  const cibles = [
    ...chs.map(k => [`ch${k}`, k === 0 ? 0 : Math.max(0, tops[k] + loc * (tops[k + 1] - tops[k]) - vh / 2)]),
    ...trs.map(k => [`tr${k}`, Math.max(0, tops[k] - vh / 2)]),
    ...ys.map(y => [`y${y}`, y]),
  ];
  for (const [nom, y] of cibles) {
    await page.evaluer(`__motion.aller(${Math.round(y)})`);
    await pause(attente);
    writeFileSync(join(SORTIE, `${suffixe}-${nom}.png`), await page.capture());
    console.log(`capturé ${suffixe}-${nom} (y=${Math.round(y)})`);
  }
  if (survol != null || fiche != null) {
    await page.evaluer(`__motion.aller(${Math.round(tops[4] + 0.3 * (tops[5] - tops[4]) - vh / 2)})`);
    await pause(1500);
  }
  if (survol != null) {
    const c = await page.evaluer(`(() => { const r = document.querySelectorAll('.rang')[${Number(survol)}].getBoundingClientRect(); return [r.x + r.width / 3, r.y + r.height / 2]; })()`);
    await page.envoyer('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c[0], y: c[1] });
    await pause(1800);
    writeFileSync(join(SORTIE, `${suffixe}-survol${survol}.png`), await page.capture());
    console.log(`capturé ${suffixe}-survol${survol}`);
  }
  if (fiche != null) {
    await page.evaluer(`document.querySelectorAll('.rang')[${Number(fiche)}].click()`);
    await pause(1200);
    writeFileSync(join(SORTIE, `${suffixe}-fiche${fiche}.png`), await page.capture());
    console.log(`capturé ${suffixe}-fiche${fiche}`);
  }
  console.log(`débordement horizontal : ${await page.evaluer('document.scrollingElement.scrollWidth > innerWidth')}`);
  console.log(page.erreurs.length ? `ERREURS :\n${page.erreurs.join('\n')}` : 'aucune erreur console');
} finally {
  page.fermer();
  await nav.fermer();
  serveur.arreter();
}
