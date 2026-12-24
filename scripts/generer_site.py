"""Transforme le cache d'analyses en données pour le site.

- site/data/summary.json : tous les agrégats, la liste des parties et les pires moments ;
- site/data/games/<id>.json : le détail coup par coup, pour le visualiseur ;
- site/data/repertoire.json : ce que je joue dans les positions des leçons d'ouverture.
"""

import sys
from collections import defaultdict
from datetime import datetime, timezone

import chess
import chess.pgn

from classement import classer, perte, phases, precision_coup, precision_partie, proba_gain
from commun import (DOSSIER_ANALYSES, DOSSIER_PARTIES, DOSSIER_SITE_DATA, INDEX_PARTIES, LECONS,
                    ecrire_json, lire_config, lire_json)
from ouvertures import FAMILLES, famille
from repertoire import Repertoire

CATEGORIES = ("meilleur", "excellent", "bon", "imprecision", "erreur", "gaffe")
FAUTES = ("imprecision", "erreur", "gaffe")
PHASES = ("ouverture", "milieu", "finale")
CADENCES = ("bullet", "blitz", "rapid", "daily")


def motif_fin(termination):
    """Traduit la fin de partie annoncée par Chess.com."""
    for anglais, francais in (
        ("checkmate", "échec et mat"), ("resignation", "abandon"), ("abandoned", "partie quittée"),
        ("insufficient", "matériel insuffisant"), ("on time", "au temps"), ("agreement", "accord mutuel"),
        ("repetition", "répétition"), ("stalemate", "pat"), ("50", "règle des 50 coups"),
    ):
        if anglais in termination:
            return francais
    return ""


def infos_partie(ident, meta, pseudo):
    """Informations générales d'une partie, lues dans les en-têtes du PGN."""
    with open(DOSSIER_PARTIES / meta["fichier"], encoding="utf-8") as fichier:
        entetes = chess.pgn.read_headers(fichier)
    blancs = entetes["White"].lower() == pseudo
    if entetes["Result"] == "1/2-1/2":
        resultat = "nulle"
    else:
        resultat = "victoire" if (entetes["Result"] == "1-0") == blancs else "defaite"
    moi, adversaire = ("White", "Black") if blancs else ("Black", "White")

    def elo(camp):
        valeur = entetes.get(camp + "Elo", "")
        return int(valeur) if valeur.isdigit() else None

    return {
        "id": ident,
        "url": meta["url"],
        "fin": meta["fin"],
        "cadence": meta["cadence"],
        "classee": meta["classee"],
        "couleur": "blancs" if blancs else "noirs",
        "resultat": resultat,
        "motif": motif_fin(entetes.get("Termination", "")),
        "elo": elo(moi),
        "adversaire": entetes[adversaire],
        "elo_adversaire": elo(adversaire),
        "eco": entetes.get("ECO", ""),
        "ouverture": famille(entetes.get("ECOUrl", "")),
        "analysee": False,
    }


def detailler(positions, seuils):
    """Ajoute à chaque coup sa perte, sa catégorie, sa précision et sa phase."""
    gains = [proba_gain(p["eval"]) for p in positions]
    etapes = phases([chess.Board(p["fen"]) for p in positions])
    coups, pertes = [], []
    for i in range(1, len(positions)):
        avant, apres = positions[i - 1], positions[i]
        blancs = i % 2 == 1
        est_meilleur = apres["uci"] == avant.get("meilleur_uci")
        # Deux analyses successives diffèrent toujours un peu : le coup du moteur ne coûte rien.
        points = 0.0 if est_meilleur else perte(gains[i - 1], gains[i], blancs)
        pertes.append(points)
        coups.append({
            "classe": classer(points, est_meilleur, seuils),
            "perte": round(points, 1),
            "precision": round(precision_coup(points), 1),
            "phase": etapes[i - 1],
        })
    return coups, precision_partie(gains, pertes) if pertes else (None, None), gains


def bilan_coups(coups):
    """Nombre de coups par catégorie, et total de précision par phase."""
    comptes = dict.fromkeys(CATEGORIES, 0)
    par_phase = {p: {"coups": 0, "somme": 0.0, "fautes": 0, "gaffes": 0} for p in PHASES}
    for coup in coups:
        comptes[coup["classe"]] += 1
        phase = par_phase[coup["phase"]]
        phase["coups"] += 1
        phase["somme"] += coup["precision"]
        phase["fautes"] += coup["classe"] in FAUTES
        phase["gaffes"] += coup["classe"] == "gaffe"
    return comptes, par_phase


def moyenne(valeurs, decimales=1):
    valeurs = [v for v in valeurs if v is not None]
    return round(sum(valeurs) / len(valeurs), decimales) if valeurs else None


def agreger(parties):
    """Statistiques d'un ensemble de parties. Les moyennes ne portent que sur les analysées."""
    analysees = [p for p in parties if p["precision"] is not None]
    resultats = {r: sum(p["resultat"] == r for p in parties) for r in ("victoire", "nulle", "defaite")}
    phases_total = {}
    for nom in PHASES:
        cumul = {c: sum(p["phases"][nom][c] for p in analysees) for c in ("coups", "somme", "fautes", "gaffes")}
        n = cumul["coups"]
        phases_total[nom] = {
            "coups": n,
            "precision": round(cumul["somme"] / n, 1) if n else None,
            "fautes_pour_100": round(100 * cumul["fautes"] / n, 1) if n else None,
            "gaffes_pour_100": round(100 * cumul["gaffes"] / n, 1) if n else None,
        }
    return {
        "parties": len(parties),
        "analysees": len(analysees),
        "victoires": resultats["victoire"],
        "nulles": resultats["nulle"],
        "defaites": resultats["defaite"],
        "precision": moyenne(p["precision"] for p in analysees),
        "par_partie": {c: moyenne((p["comptes"][c] for p in analysees), 2) for c in CATEGORIES},
        "phases": phases_total,
    }


def agreger_ouvertures(parties):
    """Une ligne par famille d'ouverture et par couleur, les plus jouées d'abord."""
    groupes = defaultdict(list)
    for partie in parties:
        groupes[partie["couleur"], partie["ouverture"]].append(partie)
    lignes = {"blancs": [], "noirs": []}
    for (couleur, nom), groupe in groupes.items():
        total = agreger(groupe)
        lignes[couleur].append({
            "nom": nom,
            **{c: total[c] for c in ("parties", "analysees", "victoires", "nulles", "defaites", "precision")},
            "taux_victoire": round(100 * total["victoires"] / total["parties"], 1),
        })
    for couleur in lignes:
        lignes[couleur].sort(key=lambda o: (-o["parties"], o["nom"]))
    return lignes


def exercice(partie, positions, coups, i):
    """Fiche d'une gaffe : position, coup joué, coup attendu, coups légaux pour l'échiquier."""
    avant, apres = positions[i - 1], positions[i]
    plateau = chess.Board(avant["fen"])
    legaux = defaultdict(list)
    for coup in plateau.legal_moves:
        arrivee = chess.square_name(coup.to_square)
        if arrivee not in legaux[chess.square_name(coup.from_square)]:
            legaux[chess.square_name(coup.from_square)].append(arrivee)
    return {
        "partie": partie["id"],
        "demi_coup": i,
        "perte": coups[i - 1]["perte"],
        "phase": coups[i - 1]["phase"],
        "fen": avant["fen"],
        "dernier_coup": avant.get("uci"),
        "joue": apres["san"],
        "joue_uci": apres["uci"],
        "meilleur": avant["meilleur"],
        "meilleur_uci": avant["meilleur_uci"],
        "variante": avant["variante"],
        "punition": apres.get("variante", []),
        "eval_avant": avant["eval"],
        "eval_apres": apres["eval"],
        "legaux": legaux,
    }


def main():
    config = lire_config()
    seuils, pseudo = config["seuils_perte"], config["pseudo"].lower()
    index = lire_json(INDEX_PARTIES, {"parties": {}})["parties"]
    parties, exercices, moteurs, profondeurs = [], [], set(), set()
    repertoire = Repertoire(lire_json(LECONS))

    # On repart d'un dossier propre : il est entièrement regénéré à chaque fois.
    for ancien in (DOSSIER_SITE_DATA / "games").glob("*.json"):
        ancien.unlink()

    for ident, meta in sorted(index.items(), key=lambda e: e[1]["fin"], reverse=True):
        partie = infos_partie(ident, meta, pseudo)
        partie.update(precision=None, precision_adversaire=None)
        parties.append(partie)
        analyse = lire_json(DOSSIER_ANALYSES / f"{ident}.json")
        if analyse is None:
            continue
        positions = analyse["positions"]
        repertoire.ajouter(partie, positions)
        coups, precisions, gains = detailler(positions, seuils)
        camp = 0 if partie["couleur"] == "blancs" else 1
        comptes, par_phase = bilan_coups(coups[camp::2])
        partie.update(
            analysee=True,
            coups=(len(coups) + 1) // 2,
            precision=precisions[camp],
            precision_adversaire=precisions[1 - camp],
            comptes=comptes,
            phases=par_phase,
        )
        moteurs.add(analyse["moteur"])
        profondeurs.add(analyse["profondeur"])
        for i in range(camp + 1, len(positions), 2):
            if coups[i - 1]["classe"] == "gaffe":
                exercices.append(exercice(partie, positions, coups, i))

        # Détail de la partie : une entrée par position, la première étant le départ.
        detail = []
        for i, position in enumerate(positions):
            entree = {**position, "gain": round(gains[i], 1)}
            if i:
                entree.update(coups[i - 1])
            detail.append(entree)
        ecrire_json(DOSSIER_SITE_DATA / "games" / f"{ident}.json", {
            **{c: v for c, v in partie.items() if c != "phases"},
            "profondeur": analyse["profondeur"], "moteur": analyse["moteur"], "positions": detail,
        })

    # À perte égale, on montre d'abord les gaffes les plus récentes (tri stable).
    exercices.sort(key=lambda e: -e["perte"])
    par_cadence = {"toutes": parties}
    par_cadence.update({c: [p for p in parties if p["cadence"] == c] for c in CADENCES})
    elo = {
        # Du plus ancien au plus récent : [date de fin, Elo après la partie].
        c: [[p["fin"], p["elo"]] for p in reversed(par_cadence[c]) if p["classee"] and p["elo"]]
        for c in CADENCES
    }
    resume = {
        "pseudo": config["pseudo"],
        "depot": config["depot"],  # pour le bouton « Analyser »
        "genere_le": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "moteurs": sorted(moteurs),
        "profondeurs": sorted(profondeurs),
        "seuils": seuils,
        # Pour nommer les ouvertures des parties récupérées par le bouton « Actualiser ».
        "familles": FAMILLES,
        "bilan": {c: agreger(liste) for c, liste in par_cadence.items()},
        "ouvertures": {c: agreger_ouvertures(liste) for c, liste in par_cadence.items()},
        "elo": elo,
        "pires_moments": exercices[: config["nombre_pires_moments"]],
        # Le détail par phase n'est utile qu'aux agrégats ci-dessus.
        "parties": [{c: v for c, v in p.items() if c != "phases"} for p in parties],
    }
    ecrire_json(DOSSIER_SITE_DATA / "summary.json", resume)
    ecrire_json(DOSSIER_SITE_DATA / "repertoire.json", repertoire.resume())
    total = resume["bilan"]["toutes"]
    print(f"{total['parties']} parties, {total['analysees']} avec précision, "
          f"{len(exercices)} gaffes, précision moyenne {total['precision']}")


if __name__ == "__main__":
    sys.exit(main())
