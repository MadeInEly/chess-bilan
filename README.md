# chess-bilan

Bilan de mes parties Chess.com ([madeinelytiktok](https://www.chess.com/member/madeinelytiktok)), analysées avec le
[Stockfish officiel](https://github.com/official-stockfish/Stockfish) et publiées sur GitHub Pages. Pas de serveur, pas de
clé API : GitHub Actions fait l'analyse, le site ne fait qu'afficher des fichiers JSON.

## Comment ça marche

Chaque jour à 3 h 17 UTC, le workflow [`analyse.yml`](.github/workflows/analyse.yml) :

1. télécharge les nouvelles parties depuis l'API publique de Chess.com (`scripts/recuperer_parties.py`) ;
2. télécharge le binaire officiel de la dernière version stable de Stockfish, vérifie son empreinte SHA-256 et affiche sa
   version dans les logs ;
3. analyse les parties absentes du cache, des plus récentes aux plus anciennes (`scripts/analyser.py`) ;
4. classe les coups et prépare les données du site (`scripts/generer_site.py`) ;
5. commite les données et déploie le site.

```
config.json                réglages
scripts/                   récupération, analyse, calculs, génération
tests/                     tests des calculs
moteur/                    compilation de Stockfish pour le navigateur
data/games/                PGN bruts, et index.json (cadence, date de fin…)
data/analysis/<id>.json    cache : évaluations brutes de Stockfish, une partie par fichier
site/                      site statique (HTML, CSS, JavaScript sans framework)
site/data/summary.json     agrégats, liste des parties et pires moments
site/data/games/           détail par partie, regénéré à chaque déploiement (non versionné)
site/lecons/               leçons d'ouverture
```

Les variantes (Chess960, etc.) sont ignorées : elles fausseraient les statistiques d'ouverture.

## Bouton « Actualiser »

Dans l'onglet **Parties**, il interroge Chess.com depuis le navigateur et ajoute les parties qui manquent, sans toucher aux
autres. Elles apparaissent « en attente » et restent dans ce navigateur jusqu'à leur analyse. D'ici là, elles ne
comptent pas dans le tableau de bord.

## Bouton « Analyser »

À côté d'« Actualiser », il lance le workflow sans attendre l'exécution quotidienne, suit son avancement, puis recharge les
données. Il est réservé au propriétaire du dépôt : GitHub demande une clé d'accès, à saisir une fois par navigateur.

- Le site guide la création d'une clé « fine-grained » limitée à ce dépôt, avec la seule permission **Actions : Read and
  write**. Une telle clé peut lancer, annuler ou supprimer des exécutions, mais pas modifier le code.
- Elle est gardée dans le navigateur (localStorage) et envoyée uniquement à `api.github.com`. Elle n'est ni dans le site ni
  dans le dépôt. Ne la saisis pas sur un ordinateur partagé.
- « Oublier la clé GitHub » l'efface du navigateur. Pour la révoquer vraiment, supprime-la dans les
  [réglages GitHub](https://github.com/settings/personal-access-tokens).

## Voir le meilleur coup

Dans le visualiseur, « Meilleur coup » montre ce que tu pouvais jouer : à la place du coup affiché si c'est le tien, ou dans
la position affichée si c'est à toi de jouer. Pour les coups de la partie, la réponse vient de l'analyse déjà enregistrée :
rien n'est téléchargé.

## Essayer un autre coup

Dans le visualiseur, déplace une pièce pour quitter la partie et jouer ta propre suite, pour les deux camps. Stockfish juge
chaque coup avec la même profondeur et les mêmes seuils que le reste du site. « Revenir à la partie » ramène à la position de
départ ; la partie enregistrée n'est jamais modifiée.

Ici, Stockfish tourne dans le navigateur, sans serveur :

- `moteur/compiler.sh` compile les sources officielles, non modifiées, avec leur cible `wasm32` (Emscripten).
  `moteur/adaptateur.cpp` est lié à côté pour transmettre les commandes de la page. La CI vérifie que le moteur répond avant
  de publier, et garde le résultat en cache.
- Le réseau de neurones pèse environ 79 Mo. Il n'est téléchargé qu'après accord, une seule fois par navigateur.
- `site/sw.js` ajoute les en-têtes d'isolation dont les threads ont besoin, ce que GitHub Pages ne permet pas de régler. La
  page se recharge donc une fois à la première visite.

Les évaluations peuvent différer un peu de celles de la partie : deux recherches de Stockfish ne sont jamais identiques.

## Réviser ses gaffes

L'onglet « Révision » reprend toutes mes gaffes, par séries de 10. Une position réussie du premier coup revient après 3, 7, 21
puis 60 jours ; une position ratée revient une fois dans la même série, puis le lendemain. Les séries commencent par ce qui est à
revoir, puis ajoutent des gaffes jamais vues, les plus récentes d'abord.

Un autre coup que celui de Stockfish est accepté s'il est presque aussi bon : Stockfish le vérifie dans le navigateur. Les
progrès sont gardés dans le navigateur (localStorage), donc séparément sur chaque appareil.

## Apprendre les ouvertures

L'onglet « Apprendre » propose des leçons pour les Blancs et pour les Noirs : on découvre chaque ligne avec ses explications,
puis on la rejoue de mémoire. Les lignes jouées sans faute sont retenues dans le navigateur (localStorage).

Les leçons sont dans [`site/lecons/ouvertures.json`](site/lecons/ouvertures.json). Pour en ajouter une, copie une leçon
existante : les coups sont en notation anglaise (`Nf3`), chacun de mes coups a une explication, et une ligne finit par un de mes
coups. Les tests vérifient tout cela. `scripts/repertoire.py` les compare ensuite à mes parties (résultats, coups habituels).

## Analyse libre

L'onglet « Analyse » est un échiquier libre : on joue pour les deux camps depuis la position de départ, une
position FEN ou une partie PGN, et Stockfish juge chaque coup dans le navigateur.

## Relancer une analyse

Onglet **Actions** → **Analyse et déploiement** → **Run workflow**. Trois réglages :

- **max_parties** : nombre de parties à analyser pendant cette exécution (50 par défaut) ;
- **profondeur** : vide pour garder celle de `config.json` ;
- **reanalyser** : reprend aussi les parties déjà analysées à une autre profondeur.

Pour refaire une seule partie, supprime son fichier dans `data/analysis/` et relance le workflow.

Une exécution s'arrête de prendre de nouvelles parties après 300 minutes (`duree_max_minutes`), pour rester sous la limite
de 6 heures de GitHub. Les parties restantes sont faites la fois suivante.

## Changer la profondeur

Modifie `profondeur` dans [`config.json`](config.json). Les nouvelles parties utiliseront cette valeur ; les anciennes
gardent la leur, sauf si tu lances le workflow avec **reanalyser**. Chaque niveau en plus allonge nettement le calcul.

## Classement des coups

Chaque évaluation est convertie en probabilité de gain, avec la [formule de Lichess](https://lichess.org/page/accuracy).
Un coup est classé selon les points de probabilité (sur 100) qu'il fait perdre :

| Catégorie | Points perdus |
|---|---|
| Meilleur coup | c'est le coup de Stockfish |
| Excellent | moins de 2 |
| Bon | de 2 à 10 |
| Imprécision | de 10 à 20 |
| Erreur | de 20 à 30 |
| Gaffe | 30 ou plus |

Ces seuils se règlent dans `config.json` (`seuils_perte`). Lichess est deux fois plus sévère : l'équivalent de ses seuils
est 5, 10 et 15. Les changer ne demande pas de relancer Stockfish : les catégories sont recalculées au déploiement.

La précision d'une partie suit aussi la méthode de Lichess. Elle peut différer de celle affichée par Chess.com, dont la
formule n'est pas la même.

## Lancer en local

Il faut Python 3.11 ou plus récent et un [binaire officiel de Stockfish](https://github.com/official-stockfish/Stockfish/releases/latest).

```
pip install -r requirements.txt
python scripts/recuperer_parties.py
python scripts/analyser.py --max 5 --stockfish chemin/vers/stockfish
python scripts/generer_site.py
python -m http.server --directory site
```

Tests : `python -m unittest discover tests`

## Bon à savoir

GitHub désactive les workflows planifiés d'un dépôt public resté 60 jours sans activité. Les commits automatiques comptent
comme activité ; si la planification s'arrête quand même, réactive-la depuis l'onglet Actions.

## Licences

Ce projet est distribué sous licence [GPL-3.0](LICENSE). Il s'appuie sur :

- [Stockfish](https://github.com/official-stockfish/Stockfish) (GPL-3.0), par les développeurs de Stockfish. Le binaire
  n'est pas dans ce dépôt : il est téléchargé depuis les releases officielles à chaque analyse. La version pour navigateur est
  compilée par la CI depuis les sources officielles ; tout ce qu'il faut pour la reconstruire est dans `moteur/` ;
- [chessground](https://github.com/lichess-org/chessground) 10.5.0 (GPL-3.0), par Lichess, copié dans `site/vendor/chessground/` ;
- [chess.js](https://github.com/jhlywa/chess.js) 1.4.0 (BSD-2-Clause), par Jeff Hlywa, copié dans `site/vendor/chess.js/` ;
- [python-chess](https://github.com/niklasf/python-chess) (GPL-3.0), par Niklas Fiekas.

Projet personnel, sans lien avec Chess.com ni Lichess.
