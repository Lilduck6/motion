import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMES, N_ECLATS, forme, melanger, tampon } from '../js/lib/cristal.js';

for (const nom of Object.keys(FORMES)) {
  test(`forme « ${nom} » : directions unitaires, longueurs et rayons positifs, rien d'invalide`, () => {
    const f = forme(nom);
    for (let i = 0; i < N_ECLATS; i++) {
      const l = Math.hypot(f.dir[i * 3], f.dir[i * 3 + 1], f.dir[i * 3 + 2]);
      assert.ok(Math.abs(l - 1) < 1e-5, `direction ${i} non unitaire (${l})`);
      assert.ok(f.len[i] > 0.3 && f.len[i] < 4, `longueur ${i} : ${f.len[i]}`);
      assert.ok(f.rad[i] > 0.03 && f.rad[i] < 0.4, `rayon ${i} : ${f.rad[i]}`);
      assert.ok(Number.isFinite(f.roll[i]));
    }
  });
}

test('les éclats d’une même forme ne partent pas tous du même côté', () => {
  for (const nom of Object.keys(FORMES)) {
    const f = forme(nom);
    let sx = 0, sy = 0, sz = 0;
    for (let i = 0; i < N_ECLATS; i++) { sx += f.dir[i * 3]; sy += f.dir[i * 3 + 1]; sz += f.dir[i * 3 + 2]; }
    assert.ok(Math.hypot(sx, sy, sz) / N_ECLATS < 0.45, `${nom} : résultante trop forte`);
  }
});

test('le mélange vaut A à 0 et B à 1, et reste unitaire entre les deux', () => {
  const A = forme('floraison'), B = forme('couronne'), o = tampon();
  melanger(A, B, 0, 0.55, o);
  for (let i = 0; i < N_ECLATS; i++) assert.ok(Math.abs(o.len[i] - A.len[i]) < 1e-6);
  melanger(A, B, 1, 0.55, o);
  for (let i = 0; i < N_ECLATS; i++) assert.ok(Math.abs(o.len[i] - B.len[i]) < 1e-6);
  for (const k of [0.1, 0.35, 0.5, 0.8]) {
    melanger(A, B, k, 0.55, o);
    for (let i = 0; i < N_ECLATS; i++) {
      assert.ok(Math.abs(Math.hypot(o.dir[i * 3], o.dir[i * 3 + 1], o.dir[i * 3 + 2]) - 1) < 1e-5);
      assert.ok(Number.isFinite(o.len[i]) && o.len[i] > 0);
    }
  }
});

test('forme inconnue : erreur claire', () => {
  assert.throws(() => forme('nimporte'), /forme inconnue/);
});
