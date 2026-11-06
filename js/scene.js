// Scène WebGL unique (Three.js, sans build) : le cristal (30 éclats en une seule InstancedMesh + un cœur lumineux),
// le champ d'épines sombres au premier plan, la poussière en suspension et un halo (bloom).
// Elle ne décide rien : main.js lui donne l'état (chapitre courant, avancement, pointeur, énergie du défilement) à chaque image.
// Canvas transparent : les mots géants (HTML) passent derrière le cristal.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { N_ECLATS, forme, melanger, tampon, hasard, mixer, lisse, borne } from './lib/cristal.js?v=1';
import { CHAPITRES } from './lib/chapitres.js?v=1';

const rvb = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mixTab = (a, b, k) => a.map((v, i) => mixer(v, b[i], k));
const LUM = CHAPITRES.map(c => ({ ...c.lumiere, coeurRvb: rvb(c.lumiere.coeur), rimRvb: rvb(c.lumiere.rim), cleRvb: rvb(c.lumiere.cle), partRvb: rvb(c.lumiere.part) }));

const ZC = 11;              // distance (devant la caméra) du champ d'épines
const R_BASE = 0.3;         // rayon où les éclats prennent racine, autour du cœur

const VERT_POUSSIERE = `
  attribute float aGraine;
  uniform float uT, uPx, uE;
  varying float vA;
  void main() {
    vec3 p = position;
    p.x += sin(uT * 0.11 + aGraine * 40.0) * 1.3;
    p.y = mod(p.y + uT * (0.2 + aGraine * 0.45) + 14.0, 28.0) - 14.0;
    p.z += sin(uT * 0.09 + aGraine * 25.0) * 1.1;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (0.8 + 2.0 * fract(aGraine * 7.0)) * uPx * (16.0 / -mv.z) * (1.0 + uE * 0.6);
    float bord = smoothstep(14.0, 9.0, abs(p.y));
    vA = bord * (0.25 + 0.75 * fract(aGraine * 13.0)) * (0.55 + 0.45 * sin(uT * (0.5 + aGraine) + aGraine * 20.0));
  }`;
const FRAG_POUSSIERE = `
  uniform vec3 uCol; uniform float uI;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    a *= a;
    gl_FragColor = vec4(uCol * a * vA * uI, a * vA * uI);
  }`;

/** Ajoute à un matériau physique un liseré lumineux sur les arêtes (fresnel) : c'est lui qui nourrit le halo. */
function avecLiseret(mat, uRim, uCol) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uRim = uRim;
    sh.uniforms.uRimCol = uCol;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRim;\nuniform vec3 uRimCol;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fr = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
        totalEmissiveRadiance += uRimCol * (pow(fr, 2.4) * uRim);`);
  };
  mat.customProgramCacheKey = () => 'liseret-v1';
  return mat;
}

/** Un éclat : prisme hexagonal à pointe, base en y = 0, pointe en y = 1, facettes plates. */
function geometrieEclat() {
  const profil = [new THREE.Vector2(0.0001, 0), new THREE.Vector2(1, 0), new THREE.Vector2(1, 0.7), new THREE.Vector2(0.0001, 1)];
  const g = new THREE.LatheGeometry(profil, 6).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

export function creerScene({ canvas, mobile = false, calme = false }) {
  const n = N_ECLATS;
  let pr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(pr);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 120);
  scene.add(camera);

  // ——— environnement : un studio noir et des panneaux de couleur (ce sont eux qui se reflètent sur les facettes)
  const env = new THREE.Scene();
  const panneau = (w, h, x, y, z, intensite, teinte = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(teinte).multiplyScalar(intensite), side: THREE.DoubleSide, toneMapped: false }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panneau(20, 10, -12, 14, 12, 4.2, 0xe8dcff);
  panneau(3, 26, 16, 2, -6, 16, 0x9a5cff);
  panneau(3, 22, -17, -2, -8, 8, 0x4de0ff);
  panneau(22, 5, 0, -14, 10, 2, 0xff4fd8);
  panneau(6, 6, 6, 6, 18, 2.5, 0xffffff);
  panneau(16, 2, 0, 18, -10, 4.5, 0xc9a2ff);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.02).texture;
  scene.environmentIntensity = 1.0;
  pmrem.dispose();

  // ——— lumières
  const cle = new THREE.DirectionalLight(0xd9c8ff, 2.4);
  cle.position.set(-10, 14, 14);
  scene.add(cle);
  const contre = new THREE.DirectionalLight(0x7fe9ff, 1.4);
  contre.position.set(12, 4, -14);
  scene.add(contre);
  scene.add(new THREE.HemisphereLight(0x6a4fb0, 0x05030a, 0.25));
  const coeur = new THREE.PointLight(0x9a5cff, 0, 30, 1.6);
  scene.add(coeur);

  // ——— le cristal
  const groupe = new THREE.Group();
  scene.add(groupe);
  const uRim = { value: 2.4 };
  const uRimCol = { value: new THREE.Color('#c9a2ff') };
  const uGlow = { value: 1.6 };
  const uGlowCol = { value: new THREE.Color('#9a5cff') };
  const matEclat = avecLiseret(new THREE.MeshPhysicalMaterial({
    color: 0x120826, metalness: 0.35, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04,
    iridescence: 0.6, iridescenceIOR: 1.5, iridescenceThicknessRange: [160, 560], envMapIntensity: 2.6,
  }), uRim, uRimCol, uGlow, uGlowCol);
  const eclats = new THREE.InstancedMesh(geometrieEclat(), matEclat, n);
  eclats.frustumCulled = false;
  const teinteInst = new THREE.Color();
  for (let i = 0; i < n; i++) eclats.setColorAt(i, teinteInst.setHSL(0.74 + 0.05 * hasard(i * 3 + 9), 0.55, 0.5 + 0.5 * hasard(i * 5 + 4)));
  eclats.instanceColor.needsUpdate = true;
  groupe.add(eclats);

  const matCoeur = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const noyau = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), matCoeur);
  groupe.add(noyau);

  // ——— le champ d'épines, au premier plan, collé à la caméra
  const uRimC = { value: 1.6 };
  const uRimColC = { value: new THREE.Color('#b896ff') };
  const matEpine = avecLiseret(new THREE.MeshPhysicalMaterial({
    color: 0x0a0414, metalness: 0.3, roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: 1.2,
  }), uRimC, uRimColC, { value: 0 }, { value: new THREE.Color(0) });
  const geoEpine = new THREE.ConeGeometry(0.5, 1, 5, 1, true).toNonIndexed();
  geoEpine.translate(0, 0.5, 0);
  geoEpine.computeVertexNormals();
  const NE = mobile ? 120 : 260;
  const epines = new THREE.InstancedMesh(geoEpine, matEpine, NE);
  epines.frustumCulled = false;
  const champ = new THREE.Group();
  champ.add(epines);
  camera.add(champ);
  const hauteurVue = fov => 2 * ZC * Math.tan((fov * Math.PI) / 360);
  function construireChamp() {
    const demiH = hauteurVue(30) / 2, demiL = demiH * camera.aspect;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), ax = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < NE; i++) {
      const x = (hasard(i * 3 + 100) * 2 - 1) * demiL * 1.15;
      const bord = Math.min(1, Math.abs(x) / demiL);
      const h = demiH * (0.16 + 0.9 * Math.pow(hasard(i * 3 + 101), 2.3)) * (0.5 + 0.9 * bord * bord);
      const w = 0.07 + 0.2 * hasard(i * 3 + 102);
      p.set(x, -demiH * 0.98, -ZC + (hasard(i * 7 + 103) - 0.5) * 3);
      q.setFromAxisAngle(ax, (hasard(i * 7 + 104) - 0.5) * 0.7 - (x / demiL) * 0.35);
      sc.set(w, h, w);
      m4.compose(p, q, sc);
      epines.setMatrixAt(i, m4);
    }
    epines.instanceMatrix.needsUpdate = true;
  }

  // ——— poussière en suspension
  const NP = mobile ? 200 : 420;
  const gp = new THREE.BufferGeometry();
  const pp = new Float32Array(NP * 3), gr = new Float32Array(NP);
  for (let i = 0; i < NP; i++) {
    pp[i * 3] = (hasard(i * 3 + 1) - 0.5) * 36;
    pp[i * 3 + 1] = (hasard(i * 3 + 2) - 0.5) * 28;
    pp[i * 3 + 2] = (hasard(i * 3 + 3) - 0.5) * 26 - 2;
    gr[i] = hasard(i * 7 + 5);
  }
  gp.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  gp.setAttribute('aGraine', new THREE.BufferAttribute(gr, 1));
  const uni = { uT: { value: 0 }, uPx: { value: pr }, uE: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) }, uI: { value: 0.6 } };
  const poussiere = new THREE.Points(gp, new THREE.ShaderMaterial({
    vertexShader: VERT_POUSSIERE, fragmentShader: FRAG_POUSSIERE, uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  poussiere.frustumCulled = false;
  scene.add(poussiere);

  // ——— post-traitement : halo (bloom) sur fond transparent
  const w0 = window.innerWidth, h0 = window.innerHeight;
  const cibleRendu = new THREE.WebGLRenderTarget(w0 * pr, h0 * pr, { type: THREE.HalfFloatType, samples: mobile ? 0 : 4 });
  const composer = new EffectComposer(renderer, cibleRendu);
  composer.setPixelRatio(pr);
  composer.setSize(w0, h0);
  composer.addPass(new RenderPass(scene, camera));
  const halo = new UnrealBloomPass(new THREE.Vector2(w0, h0), 0.5, 0.55, 1.05);
  composer.addPass(halo);
  composer.addPass(new OutputPass());

  // ——— tampons réutilisés à chaque image
  const bufC = tampon(n);
  const m4 = new THREE.Matrix4(), qd = new THREE.Quaternion(), qr = new THREE.Quaternion(), vp = new THREE.Vector3(), vs = new THREE.Vector3(), vd = new THREE.Vector3();
  const HAUT = new THREE.Vector3(0, 1, 0);
  const couleurTmp = new THREE.Color();
  let fovActuel = 0;
  let halos = true;

  function redimensionner() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    construireChamp();
  }
  redimensionner();

  return {
    renderer,
    redimensionner,
    /** Allège le rendu si la machine peine : pixels réduits, plus de halo. */
    basseQualite() {
      pr = 1;
      renderer.setPixelRatio(1);
      uni.uPx.value = 1;
      halos = false;
      redimensionner();
    },
    infos() { return { ...renderer.info.render, geometries: renderer.info.memory.geometries, pr, halos }; },

    /**
     * s : { i, t, locals, pos, souris: {x, y}, energie, survol: {rvb, force}, intro }
     *   i, t : chapitre courant et avancement vers le suivant ; locals : avancement dans chaque chapitre ; pos : position fractionnaire ;
     *   souris : position lissée (-1 à 1) ; energie : vitesse de défilement lissée ;
     *   survol : couleur (rvb) du projet survolé et sa présence (0-1) ; intro : 0 à 1 (assemblage au chargement).
     */
    rendre(dt, t, s) {
      const { i, t: k, locals, pos, souris, energie, survol, intro } = s;
      const dernier = CHAPITRES.length - 1;
      const j = Math.min(i + 1, dernier);
      const A = CHAPITRES[i], B = CHAPITRES[j];
      const kk = j !== i ? k : 0;
      const e = Math.min(1.1, energie);
      const fige = calme;
      const tt = fige ? 0 : t;

      // forme
      const fA = forme(A.forme), fB = forme(B.forme);
      const src = kk > 0.0004 ? melanger(fA, fB, kk, 0.55, bufC) : fA;
      const grand = camera.aspect >= 1.3;      // grand écran : le cristal reste dans le haut, au-dessus des mots
      const ech = c => (grand ? c.echelleG ?? c.echelle : c.echelle);
      const echelle = mixer(ech(A), ech(B), kk) * (0.0001 + lisse(borne(intro * 1.6)));
      const ouv = survol.force * 0.28;
      for (let q = 0; q < n; q++) {
        const rang = q / (n - 1);
        const ii = lisse(borne(intro * 2.2 - rang * 1.1));
        const souffle = fige ? 1 : 1 + 0.05 * Math.sin(tt * 0.8 + q * 1.7) + e * 0.2 * (hasard(q * 3 + 1) - 0.2);
        const longueur = src.len[q] * souffle * (1 + ouv) * Math.max(ii, 1e-4);
        vd.set(src.dir[q * 3], src.dir[q * 3 + 1], src.dir[q * 3 + 2]);
        vp.copy(vd).multiplyScalar(R_BASE);
        qd.setFromUnitVectors(HAUT, vd);
        qr.setFromAxisAngle(HAUT, src.roll[q]);
        qd.multiply(qr);
        vs.set(src.rad[q], longueur, src.rad[q]);
        m4.compose(vp, qd, vs);
        eclats.setMatrixAt(q, m4);
      }
      eclats.instanceMatrix.needsUpdate = true;

      // lumières
      const LA = LUM[i], LB = LUM[j];
      const coeurC = mixTab(LA.coeurRvb, LB.coeurRvb, kk);
      if (survol.force > 0.001 && survol.rvb) for (let c = 0; c < 3; c++) coeurC[c] = mixer(coeurC[c], survol.rvb[c], survol.force * 0.85);
      couleurTmp.setRGB(coeurC[0], coeurC[1], coeurC[2]);
      const lueur = mixer(LA.lueur, LB.lueur, kk) * (1 + e * 0.5) * (0.2 + 0.8 * lisse(borne(intro * 1.4)));
      matCoeur.color.copy(couleurTmp).multiplyScalar(lueur);
      noyau.scale.setScalar(echelle * (1 + 0.06 * Math.sin(tt * 1.6) + e * 0.25));
      noyau.rotation.set(tt * 0.3, tt * 0.21, 0);
      coeur.color.copy(couleurTmp);
      coeur.intensity = mixer(LA.point, LB.point, kk) * (1 + e * 0.4) * (1 + survol.force * 0.6);
      const rimC = mixTab(LA.rimRvb, LB.rimRvb, kk);
      if (survol.force > 0.001 && survol.rvb) for (let c = 0; c < 3; c++) rimC[c] = mixer(rimC[c], mixer(survol.rvb[c], 1, 0.35), survol.force * 0.7);
      uRimCol.value.setRGB(rimC[0], rimC[1], rimC[2]);
      uGlowCol.value.setRGB(coeurC[0], coeurC[1], coeurC[2]);
      uRim.value = 2.2 + e * 1.2;
      uGlow.value = 1.4 + e * 1.2 + survol.force * 0.8;
      uRimC.value = mixer(LA.champ, LB.champ, kk) * 1.0;
      uRimColC.value.setRGB(rimC[0], rimC[1], rimC[2]);
      const ck = mixTab(LA.cleRvb, LB.cleRvb, kk);
      cle.color.setRGB(ck[0], ck[1], ck[2]);
      cle.intensity = mixer(LA.cleI, LB.cleI, kk);
      cle.position.set(-10 + souris.x * 5, 14 + souris.y * 3, 14);
      halo.strength = halos ? mixer(LA.bloom, LB.bloom, kk) * (1 + e * 0.6) * (0.5 + 0.5 * lisse(borne(intro * 1.2))) : 0;
      halo.enabled = halos;
      const cp = mixTab(LA.partRvb, LB.partRvb, kk);
      uni.uCol.value.setRGB(cp[0], cp[1], cp[2]);
      uni.uI.value = mixer(LA.partI, LB.partI, kk);
      uni.uT.value = tt;
      uni.uE.value = e;

      // le cristal tourne avec le défilement et suit le pointeur
      groupe.scale.setScalar(echelle);
      const decalX = mixer(A.decalX ?? 0, B.decalX ?? 0, kk);
      groupe.position.x = camera.aspect > 1.2 ? decalX : 0;
      groupe.rotation.y = (fige ? 0 : 0.14 * tt) + pos * 0.9 + souris.x * 0.4 + survol.force * 0.5;
      groupe.rotation.x = (fige ? 0.15 : 0.22 * Math.sin(tt * 0.19)) + souris.y * -0.22;
      groupe.rotation.z = fige ? 0 : 0.08 * Math.sin(tt * 0.13);
      champ.position.x = souris.x * -0.35;
      champ.position.y = fige ? 0 : e * 0.25;

      // caméra
      const cA = A.camera(locals[i], tt), cB = j !== i ? B.camera(locals[j], tt) : cA;
      const posC = mixTab(cA.pos, cB.pos, kk), cible = mixTab(cA.cible, cB.cible, kk);
      const fov = mixer(cA.fov, cB.fov, kk);
      if (Math.abs(fov - fovActuel) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); fovActuel = fov; }
      const dx = posC[0] - cible[0], dy = posC[1] - cible[1], dz = posC[2] - cible[2];
      const unite = Math.hypot(dx, dy, dz) || 1;
      // écran étroit (ou presque carré) : la caméra recule pour que la largeur du chapitre tienne, et la scène monte pour libérer le texte
      const recul = (c, cam) => Math.max(1, (c.largeur ?? 0) / (2 * Math.tan((cam.fov * Math.PI) / 360) * camera.aspect) / (Math.hypot(cam.pos[0] - cam.cible[0], cam.pos[1] - cam.cible[1], cam.pos[2] - cam.cible[2]) || 1));
      const fitA = recul(A, cA), fitB = j !== i ? recul(B, cB) : fitA;
      const fit = mixer(fitA, fitB, kk);
      const dist = unite * fit;
      const hv = 2 * dist * Math.tan((fov * Math.PI) / 360);
      const dv = c => (grand ? c.decalG ?? c.decalV ?? -0.17 : c.decalV ?? -0.17);
      const decale = fit > 1.02 || !grand || A.decalG !== undefined ? mixer(dv(A), dv(B), kk) * hv : 0;
      camera.position.set(
        cible[0] + (dx / unite) * dist + souris.x * 0.9 * (dist / 15),
        cible[1] + (dy / unite) * dist + decale + souris.y * 0.6 * (dist / 15),
        cible[2] + (dz / unite) * dist,
      );
      camera.lookAt(cible[0], cible[1] + decale, cible[2]);

      composer.render();
    },
  };
}
