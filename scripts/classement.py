"""Calculs purs : probabilité de gain, classement des coups, précision, phases de jeu.

Les formules de probabilité de gain et de précision sont celles publiées par Lichess :
https://lichess.org/page/accuracy
Toutes les évaluations (en centipions) sont du point de vue des Blancs.
"""

import math
import statistics

import chess

PLAFOND_CP = 1000  # au-delà, et pour les mats, l'avantage est considéré comme décisif


def en_centipions(evaluation):
    """{'cp': 34} ou {'mat': -3} -> centipions bornés. 'mat' est signé (+ : les Blancs matent)."""
    if "mat" in evaluation:
        return PLAFOND_CP if evaluation["mat"] > 0 else -PLAFOND_CP
    return max(-PLAFOND_CP, min(PLAFOND_CP, evaluation["cp"]))


def proba_gain(evaluation):
    """Probabilité de gain des Blancs, de 0 à 100."""
    return 100 / (1 + math.exp(-0.00368208 * en_centipions(evaluation)))


def perte(gain_avant, gain_apres, blancs):
    """Points de probabilité de gain perdus par le joueur qui vient de jouer (jamais négatif)."""
    difference = gain_avant - gain_apres
    return max(0.0, difference if blancs else -difference)


def classer(points_perdus, est_meilleur, seuils):
    """Catégorie d'un coup selon les points de probabilité de gain perdus."""
    if est_meilleur:
        return "meilleur"
    for categorie in ("gaffe", "erreur", "imprecision"):
        if points_perdus >= seuils[categorie]:
            return categorie
    return "excellent" if points_perdus < seuils["excellent"] else "bon"


def precision_coup(points_perdus):
    """Précision d'un coup, de 0 à 100."""
    if points_perdus <= 0:
        return 100.0
    brute = 103.1668100711649 * math.exp(-0.04354415386753951 * points_perdus) - 3.166924740191411
    return max(0.0, min(100.0, brute + 1))


def precision_partie(gains, pertes):
    """Précision (Blancs, Noirs) d'une partie ; None pour un camp qui n'a pas joué.

    `gains` contient une probabilité par position (donc un élément de plus que `pertes`).
    Comme Lichess : moyenne entre une moyenne pondérée par la volatilité de la position
    (les moments tendus comptent plus) et une moyenne harmonique (qui punit les gros écarts).
    """
    taille = max(2, min(8, len(pertes) // 10))
    fenetres = [gains[:taille]] * (min(taille, len(gains)) - 2)
    fenetres += [gains[i : i + taille] for i in range(len(gains) - taille + 1)]
    poids = [max(0.5, min(12.0, statistics.pstdev(f))) for f in fenetres]

    resultat = []
    for camp in (0, 1):
        coups = [(precision_coup(p), w) for p, w in list(zip(pertes, poids))[camp::2]]
        if not coups:
            resultat.append(None)
            continue
        ponderee = sum(a * w for a, w in coups) / sum(w for _, w in coups)
        harmonique = len(coups) / sum(1 / max(1.0, a) for a, _ in coups)
        resultat.append(round((ponderee + harmonique) / 2, 1))
    return tuple(resultat)


def phases(plateaux):
    """Phase ('ouverture', 'milieu', 'finale') de chaque position d'une partie.

    Inspiré du découpage de Lichess :
    - milieu de partie : 10 pièces ou moins (hors rois et pions), ou une rangée de départ
      presque vidée, signe que le développement est fait ;
    - finale : 6 pièces ou moins.
    On ne revient jamais à une phase précédente.
    """
    resultat, etape = [], 0
    for plateau in plateaux:
        pieces = chess.popcount(plateau.occupied & ~plateau.pawns & ~plateau.kings)
        developpe = (
            chess.popcount(plateau.occupied_co[chess.WHITE] & chess.BB_RANK_1) < 4
            or chess.popcount(plateau.occupied_co[chess.BLACK] & chess.BB_RANK_8) < 4
        )
        if pieces <= 6:
            etape = 2
        elif pieces <= 10 or developpe:
            etape = max(etape, 1)
        resultat.append(("ouverture", "milieu", "finale")[etape])
    return resultat
