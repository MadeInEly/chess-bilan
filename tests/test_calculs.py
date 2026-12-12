"""Tests des calculs. À lancer depuis la racine : python -m unittest discover tests"""

import sys
import unittest
from pathlib import Path

import chess

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

from classement import classer, perte, phases, precision_coup, precision_partie, proba_gain  # noqa: E402
from generer_site import detailler  # noqa: E402
from ouvertures import INCONNUE, famille  # noqa: E402
from recuperer_parties import identifiant  # noqa: E402

SEUILS = {"excellent": 2, "imprecision": 10, "erreur": 20, "gaffe": 30}


class Classement(unittest.TestCase):
    def test_proba_gain(self):
        self.assertAlmostEqual(proba_gain({"cp": 0}), 50)
        self.assertAlmostEqual(proba_gain({"cp": 100}), 59.1, places=1)
        self.assertAlmostEqual(proba_gain({"mat": 3}) + proba_gain({"mat": -3}), 100)
        self.assertEqual(proba_gain({"cp": 5000}), proba_gain({"mat": 1}))

    def test_perte_selon_le_camp(self):
        self.assertEqual(perte(60, 40, blancs=True), 20)
        self.assertEqual(perte(60, 40, blancs=False), 0)
        self.assertEqual(perte(40, 60, blancs=False), 20)

    def test_seuils(self):
        attendus = [(0, "excellent"), (2, "bon"), (9.9, "bon"), (10, "imprecision"), (20, "erreur"), (30, "gaffe")]
        for points, categorie in attendus:
            self.assertEqual(classer(points, False, SEUILS), categorie)
        self.assertEqual(classer(50, True, SEUILS), "meilleur")

    def test_precision(self):
        self.assertEqual(precision_coup(0), 100)
        self.assertEqual(precision_coup(100), 0)
        self.assertGreater(precision_coup(5), precision_coup(10))
        self.assertEqual(precision_partie([50] * 21, [0] * 20), (100, 100))
        blancs, noirs = precision_partie([50, 20] + [20] * 19, [30] + [0] * 19)
        self.assertLess(blancs, 90)
        self.assertEqual(noirs, 100)
        # Parties très courtes : pas d'erreur, et None pour le camp qui n'a pas joué.
        self.assertEqual(precision_partie([50, 50], [0]), (100, None))


class Phases(unittest.TestCase):
    def test_progression(self):
        depart = chess.Board()
        finale = chess.Board("8/5k2/8/8/8/8/4RK2/8 w - - 0 1")
        self.assertEqual(phases([depart, finale, finale]), ["ouverture", "finale", "finale"])


class Detail(unittest.TestCase):
    def test_gaffe_des_noirs(self):
        # 1. e4 g5 (gaffe fictive) : seul le coup noir doit être sanctionné.
        plateau = chess.Board()
        positions = [{"fen": plateau.fen(), "eval": {"cp": 20}, "meilleur_uci": "e2e4"}]
        for uci, cp in (("e2e4", 20), ("g7g5", 600)):
            plateau.push_uci(uci)
            positions.append({"fen": plateau.fen(), "uci": uci, "eval": {"cp": cp}, "meilleur_uci": "e7e5"})
        coups, precisions, _ = detailler(positions, SEUILS)
        self.assertEqual([c["classe"] for c in coups], ["meilleur", "gaffe"])
        self.assertEqual(precisions[0], 100)

    def test_partie_sans_coup(self):
        coups, precisions, _ = detailler([{"fen": chess.STARTING_FEN, "eval": {"cp": 20}}], SEUILS)
        self.assertEqual((coups, precisions), ([], (None, None)))


class Divers(unittest.TestCase):
    def test_ouvertures(self):
        base = "https://www.chess.com/openings/"
        self.assertEqual(famille(base + "Italian-Game-Two-Knights-4.Ng5"), "Partie italienne")
        self.assertEqual(famille(base + "Kings-Pawn-Opening-1...e5"), "Ouverture du pion roi")
        self.assertEqual(famille(base + "Queens-Pawn-Opening-Accelerated-London-System"), "Système de Londres")
        self.assertEqual(famille(base + "Undefined"), INCONNUE)
        self.assertEqual(famille(""), INCONNUE)
        self.assertEqual(famille(base + "Autre-Chose-3.Nf3"), "Autre Chose")

    def test_identifiants(self):
        self.assertEqual(identifiant("https://www.chess.com/game/live/12"), "12")
        self.assertEqual(identifiant("https://www.chess.com/game/daily/12"), "daily-12")


if __name__ == "__main__":
    unittest.main()
