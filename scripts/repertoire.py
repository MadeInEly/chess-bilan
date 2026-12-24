"""Compare mes parties aux leçons d'ouverture (site/lecons/ouvertures.json).

Pour chaque leçon : combien de fois j'ai eu cette ouverture, et avec quel résultat.
Pour chaque position d'une leçon où c'est à moi de jouer : les coups que je joue d'habitude.
"""

from collections import Counter, defaultdict

import chess

DEMI_COUPS_MAX = 30  # au-delà, aucune leçon ne va aussi loin


def cle(fen):
    """Position sans les compteurs de coups : deux ordres de coups différents se rejoignent."""
    return " ".join(fen.split()[:4])


def positions(coups):
    """Positions successives d'une suite de coups SAN, départ compris."""
    plateau = chess.Board()
    fens = [plateau.fen()]
    for san in coups:
        plateau.push_san(san)
        fens.append(plateau.fen())
    return [cle(fen) for fen in fens]


class Repertoire:
    def __init__(self, lecons):
        self.lecons = lecons
        self.departs = {lecon["id"]: positions(lecon["depart"].split())[-1] for lecon in lecons}
        self.resultats = defaultdict(Counter)  # leçon -> victoires, nulles, défaites
        self.coups = defaultdict(Counter)  # (couleur, position) -> coups joués

    def ajouter(self, partie, positions_partie):
        """Enregistre une partie analysée ; `positions_partie` commence à la position de départ."""
        couleur, debut = partie["couleur"], positions_partie[: DEMI_COUPS_MAX + 1]
        cles = [cle(p["fen"]) for p in debut]
        for lecon in self.lecons:
            if lecon["couleur"] == couleur and self.departs[lecon["id"]] in cles:
                self.resultats[lecon["id"]][partie["resultat"]] += 1
        for i in range(0 if couleur == "blancs" else 1, len(debut) - 1, 2):
            self.coups[couleur, cles[i]][debut[i + 1]["san"]] += 1

    def resume(self):
        """{ lecons: {id: résultats}, coups: {"id/ligne/demi-coup": [[san, nombre], ...]} }"""
        habitudes = {}
        for lecon in self.lecons:
            for n, ligne in enumerate(lecon["lignes"]):
                suite = positions([coup[0] for coup in ligne["coups"]])
                for i in range(0 if lecon["couleur"] == "blancs" else 1, len(suite) - 1, 2):
                    joues = self.coups.get((lecon["couleur"], suite[i]))
                    if joues:
                        habitudes[f"{lecon['id']}/{n}/{i}"] = joues.most_common(3)
        return {
            "lecons": {ident: {"victoires": r["victoire"], "nulles": r["nulle"], "defaites": r["defaite"]}
                       for ident, r in self.resultats.items()},
            "coups": habitudes,
        }
