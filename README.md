# Motion, portfolio de motion design

Un cristal en 3D qui change de forme et de lumière à chaque chapitre, entre des mots géants en capitales romaines. Les six films listés dans la section « Projets » du site sont **des exemples**.

<img src="media/apercu.gif" width="320" alt="Aperçu animé du site sur téléphone : un cristal violet au-dessus des mots « Né du mouvement », « Forme » puis « Matière »">

**[Télécharger la vidéo complète](https://github.com/Lilduck6/motion/raw/main/media/visite.mp4)** (15 secondes, format vertical, sans son, 2 Mo)

## Ce que montre la vidéo

1. L'accueil : « Né du mouvement » et le cristal en floraison.
2. Trois chapitres, Forme, Rythme et Matière : le cristal se réorganise à chaque fois.
3. La liste des projets, puis l'invitation à écrire.

## Technique

- JavaScript sans framework ni étape de construction ; scène 3D avec Three.js, chargé par import map.
- Trente éclats dessinés en une seule fois par la carte graphique, avec une transition en cascade d'une forme à l'autre.
- Contrôles automatiques : contraste, taille des zones à toucher, navigation au clavier, mouvement réduit, repli sans 3D et sans JavaScript.

## Lancer le site chez soi

Il faut [Node.js](https://nodejs.org). Aucune dépendance à installer.

```
git clone https://github.com/Lilduck6/motion.git
cd motion
npm run serveur
```

Puis ouvrir <http://127.0.0.1:8870/motion/>. Les tests se lancent avec `npm test`.

## Crédits

Style inspiré d'une courte vidéo de code_with_Me23 ; code écrit pour ce projet.

## Auteur

Conçu et développé par Alexandre Ducret. [Voir les autres projets](https://github.com/Lilduck6).
