// Pilote minimal de Brave (Chromium) par le protocole DevTools, et petits serveurs statiques.
// Zéro dépendance (Node 22 : fetch et WebSocket natifs). Toujours un profil TEMPORAIRE dédié :
// jamais le profil personnel d'Alexandre.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const BRAVE = 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe';
export const pause = ms => new Promise(r => setTimeout(r, ms));

/** Un port TCP libre choisi par le système : jamais de collision avec un serveur resté ouvert ailleurs. */
export const portLibre = () => new Promise((ok, ko) => {
  const s = createServer();
  s.once('error', ko);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
});

async function attendreHttp(url, essais = 80) {
  for (let i = 0; i < essais; i++) {
    try { const r = await fetch(url); if (r.status < 500) return; } catch {}
    await pause(250);
  }
  throw new Error(`pas de réponse de ${url}`);
}

/** Sert `racine` sur `port` (python http.server, ou la commande [cmd, args] fournie). */
export async function servir(racine, port, commande = null) {
  const [cmd, args] = commande ?? ['python', ['-m', 'http.server', String(port), '--bind', '127.0.0.1']];
  const proc = spawn(cmd, args, { cwd: racine, stdio: 'ignore' });
  try {
    await Promise.race([
      attendreHttp(`http://127.0.0.1:${port}/`),
      new Promise((_, ko) => proc.once('error', ko)),
      // un serveur qui s'arrête tout seul (port déjà pris…) : échec immédiat et explicite
      new Promise((_, ko) => proc.once('exit', code => ko(new Error(`${cmd} s'est arrêté (code ${code}) — port ${port} déjà pris ?`)))),
    ]);
  } catch (e) {
    proc.kill();
    throw e;
  }
  return { arreter: () => proc.kill() };
}

export async function lancerNavigateur({ port = 9333 } = {}) {
  const profil = mkdtempSync(join(tmpdir(), 'brave-capture-'));
  const proc = spawn(BRAVE, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profil}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars',
    '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--mute-audio', 'about:blank',
  ], { stdio: 'ignore' });
  try {
    await Promise.race([attendreHttp(`http://127.0.0.1:${port}/json/version`), new Promise((_, ko) => proc.once('error', ko))]);
  } catch (e) {
    proc.kill();
    try { rmSync(profil, { recursive: true, force: true }); } catch {}
    throw e;
  }
  return {
    port,
    async fermer() { proc.kill(); await pause(800); try { rmSync(profil, { recursive: true, force: true }); } catch {} },
  };
}

/** Ouvre un onglet et rend un petit client : envoyer, aller, evaluer, attendre, capture, erreurs. */
export async function ouvrirPage(port) {
  const reponse = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  const cible = await reponse.json();
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  let n = 0;
  const attentes = new Map(), ecouteurs = new Map(), erreurs = [];
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && attentes.has(msg.id)) {
      const { ok, ko, minuteur } = attentes.get(msg.id);
      clearTimeout(minuteur);
      attentes.delete(msg.id);
      msg.error ? ko(new Error(msg.error.message)) : ok(msg.result);
    } else if (msg.method) (ecouteurs.get(msg.method) ?? []).forEach(f => f(msg.params));
  };
  const enVol = new Set();   // rejets des chargements en attente : réveillés si la connexion tombe
  ws.onclose = () => {
    for (const { ko, minuteur } of attentes.values()) { clearTimeout(minuteur); ko(new Error('connexion CDP fermée')); }
    attentes.clear();
    for (const ko of enVol) ko(new Error('connexion CDP fermée'));
    enVol.clear();
  };
  const envoyer = (method, params = {}, delai = 120000) => new Promise((ok, ko) => {
    const id = ++n;
    const minuteur = setTimeout(() => { attentes.delete(id); ko(new Error(`CDP ${method} : pas de réponse en ${delai} ms`)); }, delai);
    attentes.set(id, { ok, ko, minuteur });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ecouter = (method, f) => ecouteurs.set(method, [...(ecouteurs.get(method) ?? []), f]);
  const oublier = (method, f) => ecouteurs.set(method, (ecouteurs.get(method) ?? []).filter(g => g !== f));

  ecouter('Runtime.exceptionThrown', p => erreurs.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text));
  ecouter('Runtime.consoleAPICalled', p => { if (p.type === 'error') erreurs.push(p.args.map(a => a.value ?? a.description).join(' ')); });
  ecouter('Log.entryAdded', p => { if (p.entry.level === 'error') erreurs.push(`${p.entry.text} ${p.entry.url ?? ''}`.trim()); });

  const page = {
    envoyer, ecouter, erreurs,
    /** Vide les erreurs relevées (le tableau est partagé avec les écouteurs : ne jamais le réassigner). */
    viderErreurs() { erreurs.length = 0; },
    async aller(url) {
      let annuler;
      const charge = new Promise((ok, ko) => {
        const fin = () => { clearTimeout(minuteur); oublier('Page.loadEventFired', f); enVol.delete(ko); };
        const minuteur = setTimeout(() => { fin(); ko(new Error(`chargement trop long : ${url}`)); }, 60000);
        const f = () => { fin(); ok(); };
        annuler = fin;
        enVol.add(ko);
        ecouter('Page.loadEventFired', f);
      });
      // Le rejet de `charge` peut précéder l'await (Page.navigate qui répond après 60 s) : jamais « non géré ».
      charge.catch(() => {});
      // Si la navigation échoue, on désarme l'attente.
      try { await envoyer('Page.navigate', { url }); } catch (e) { annuler(); throw e; }
      await charge;
    },
    async evaluer(expression) {
      const r = await envoyer('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async attendre(expression, delai = 30000) {
      const fin = Date.now() + delai;
      while (Date.now() < fin) {
        if (await page.evaluer(expression)) return true;
        await pause(250);
      }
      throw new Error(`délai dépassé : ${expression}`);
    },
    async capture({ format = 'png', qualite, clip, pleinePage = false } = {}) {
      const { data } = await envoyer('Page.captureScreenshot', {
        format, ...(qualite ? { quality: qualite } : {}), ...(clip ? { clip } : {}), captureBeyondViewport: pleinePage,
      });
      return Buffer.from(data, 'base64');
    },
    fermer() { ws.close(); },
  };
  await envoyer('Page.enable');
  await envoyer('Runtime.enable');
  await envoyer('Log.enable');
  return page;
}
