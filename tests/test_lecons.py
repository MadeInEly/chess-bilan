"""Tests des leçons d'ouverture. À lancer depuis la racine : python -m unittest discover tests"""

import sys
import unittest
from pathlib import Path

import chess

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

from commun import LECONS, lire_json  # noqa: E402
from repertoire import DEMI_COUPS_MAX, Repertoire, positions  # noqa: E402

LECONS_SITE = lire_json(LECONS)


class Lecons(unittest.TestCase):
    def test_identifiants(self):
        self.assertEqual(len({lecon["id"] for lecon in LECONS_SITE}), len(LECONS_SITE))
        self.assertEqual({lecon["couleur"] for lecon in LECONS_SITE}, {"blancs", "noirs"})

    def test_lignes(self):
        for lecon in LECONS_SITE:
            mien = 0 if lecon["couleur"] == "blancs" else 1
            depart = lecon["depart"].split()
            for ligne in lecon["lignes"]:
                with self.subTest(lecon=lecon["id"], ligne=ligne["nom"]):
                    coups = [coup[0] for coup in ligne["coups"]]
                    self.assertLessEqual(len(coups), DEMI_COUPS_MAX)
                    self.assertEqual(coups[: len(depart)], depart)
                    # Une ligne finit par un de mes coups, et tous mes coups sont expliqués.
                    self.assertEqual((len(coups) - 1) % 2, mien)
                    self.assertTrue(all(len(coup) == 2 and coup[1] for coup in ligne["coups"][mien::2]))
                    self.assertTrue(ligne["fin"])
                    # Coups légaux, écrits exactement comme le site les affichera.
                    plateau = chess.Board()
                    for san in coups:
                        coup = plateau.parse_san(san)
                        self.assertEqual(plateau.san(coup), san)
                        plateau.push(coup)


class MesHabitudes(unittest.TestCase):
    LECON = [{"id": "x", "couleur": "blancs", "depart": "e4 e5 Nf3 Nc6",
              "lignes": [{"coups": [[san] for san in "e4 e5 Nf3 Nc6 Bc4".split()]}]}]

    @staticmethod
    def partie(coups):
        return [{"fen": fen + " 0 1", "san": san} for fen, san in zip(positions(coups), [None, *coups])]

    def test_ordre_des_coups_et_couleur(self):
        repertoire = Repertoire(self.LECON)
        # Même position par un autre ordre de coups.
        repertoire.ajouter({"couleur": "blancs", "resultat": "victoire"}, self.partie("Nf3 Nc6 e4 e5 Bb5".split()))
        repertoire.ajouter({"couleur": "noirs", "resultat": "defaite"}, self.partie("e4 e5 Nf3 Nc6 Bc4".split()))
        resume = repertoire.resume()
        self.assertEqual(resume["lecons"], {"x": {"victoires": 1, "nulles": 0, "defaites": 0}})
        self.assertEqual(resume["coups"], {"x/0/0": [("Nf3", 1)], "x/0/4": [("Bb5", 1)]})


if __name__ == "__main__":
    unittest.main()
