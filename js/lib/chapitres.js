// Les six chapitres : pour chacun, la forme du cristal, son échelle, la caméra (qui bouge avec l'avancement `l`
// du chapitre et le temps `t`) et l'éclairage. À modifier ici pour changer un plan.
//
// forme    : nom d'une forme de lib/cristal.js
// echelle  : taille du cristal
// decalX   : décalage du cristal vers la droite (unités du monde), pour dégager le texte
// halo     : position (en % de l'écran) du halo de lumière derrière le cristal
// largeur  : largeur de monde qui doit tenir à l'écran (la caméra recule si l'écran est étroit)
// decalV   : sur écran étroit, décalage vertical de la scène en fraction de la hauteur visible (négatif = vers le haut)
// echelleG, decalG : les mêmes réglages (échelle, décalage vertical) pour les grands écrans (par défaut ceux de l'écran étroit).
//            Sur grand écran le cristal occupe le haut, les mots géants le milieu, le texte le bas : le cristal ne cache jamais un mot.
// lumiere  : coeur = couleur de la lueur centrale ; rim = liseré des arêtes ; point = intensité de la lumière du cœur ;
//            cle = lumière principale (couleur, intensité) ; bloom = force du halo ; part = poussière (couleur, intensité) ;
//            champ = intensité du liseré des épines au premier plan.

const rad = d => (d * Math.PI) / 180;

export const CHAPITRES = [
  {
    id: 'haut', forme: 'floraison', echelle: 1.2, echelleG: 0.9, decalG: -0.21, largeur: 6.4, decalV: -0.21, halo: [50, 30],
    camera: (l, t) => ({ pos: [Math.sin(t * 0.1) * 0.7, 0.9 - 0.8 * l, 15.5 - 1.5 * l], cible: [0, -0.35, 0], fov: 30 }),
    lumiere: { coeur: '#9a5cff', rim: '#c9a2ff', point: 55, lueur: 2, cle: '#d9c8ff', cleI: 2.4, bloom: 0.5, part: '#b88cff', partI: 0.7, champ: 1 },
  },
  {
    id: 'forme', forme: 'gemme', echelle: 1.05, echelleG: 1.0, decalG: -0.205, largeur: 6.6, halo: [50, 30],
    camera: (l, t) => ({ pos: [-2 + 4 * l, 1.2 - 0.6 * l, 15.5], cible: [0, -0.2, 0], fov: 30 }),
    lumiere: { coeur: '#e36bff', rim: '#ffc2f4', point: 70, lueur: 2.2, cle: '#ffe3fb', cleI: 2.6, bloom: 0.55, part: '#ff9cf0', partI: 0.7, champ: 1.1 },
  },
  {
    id: 'rythme', forme: 'couronne', echelle: 1, echelleG: 0.85, decalG: -0.2, largeur: 7.4, halo: [50, 30],
    camera: (l, t) => ({ pos: [3 - 6 * l, 3.4 - 1.4 * l, 15], cible: [0, 0, 0], fov: 30 }),
    lumiere: { coeur: '#5a7dff', rim: '#a9d4ff', point: 60, lueur: 2, cle: '#d9e8ff', cleI: 2.4, bloom: 0.55, part: '#8fb4ff', partI: 0.7, champ: 1.1 },
  },
  {
    id: 'matiere', forme: 'eclat', echelle: 1, echelleG: 0.68, decalG: -0.2, largeur: 8.4, halo: [50, 30],
    camera: (l, t) => ({ pos: [Math.sin(rad(-20 + 50 * l)) * 15, 1.2 + 1.6 * l, Math.cos(rad(-20 + 50 * l)) * 15], cible: [0, 0, 0], fov: 32 }),
    lumiere: { coeur: '#7a63ff', rim: '#7fe9ff', point: 60, lueur: 2, cle: '#e8e0ff', cleI: 2.4, bloom: 0.6, part: '#9fe4ff', partI: 0.7, champ: 1.2 },
  },
  {
    id: 'projets', forme: 'gemme', echelle: 1.45, echelleG: 1.45, decalG: 0, decalX: 3.5, largeur: 5, decalV: 0.3, halo: [76, 48],
    camera: (l, t) => ({ pos: [0.6 * Math.sin(t * 0.12), 0.5, 15.5], cible: [0, 0, 0], fov: 30 }),
    lumiere: { coeur: '#7e48ee', rim: '#b896ff', point: 40, lueur: 1.6, cle: '#cdb6ff', cleI: 1.8, bloom: 0.4, part: '#b88cff', partI: 0.5, champ: 0.7 },
  },
  {
    id: 'contact', forme: 'rosace', echelle: 1.0, echelleG: 0.78, decalG: -0.2, largeur: 6.2, decalV: -0.3, halo: [50, 30],
    camera: (l, t) => ({ pos: [0, 0.6 - 0.4 * l, 15.5 - 1.2 * l], cible: [0, 0, 0], fov: 30 }),
    lumiere: { coeur: '#b36bff', rim: '#e6ccff', point: 80, lueur: 2.4, cle: '#f0e2ff', cleI: 2.8, bloom: 0.5, part: '#d6b3ff', partI: 0.8, champ: 1.2 },
  },
];
