"""Analyse les parties avec le Stockfish officiel (protocole UCI) et met le résultat en cache.

Chaque partie donne data/analysis/<id>.json, qui contient les évaluations brutes du moteur.
Une partie présente dans ce cache n'est jamais réanalysée (sauf avec --reanalyser).
Le classement des coups est fait plus tard, par generer_site.py : on peut donc changer
les seuils de config.json sans relancer Stockfish.
"""

import argparse
import os
import shutil
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import chess
import chess.engine
import chess.pgn

from commun import DOSSIER_ANALYSES, DOSSIER_PARTIES, INDEX_PARTIES, ecrire_json, lire_config, lire_json


def evaluation_blancs(score):
    """Score python-chess -> {'cp': n} ou {'mat': n}, du point de vue des Blancs."""
    blancs = score.white()
    return {"mat": blancs.mate()} if blancs.is_mate() else {"cp": blancs.score()}


def evaluer(moteur, plateau, profondeur, longueur):
    """Évalue une position : score, meilleur coup et variante principale (en SAN)."""
    if plateau.is_checkmate():
        # Le camp au trait est mat : l'autre a gagné.
        return {"eval": {"mat": -1 if plateau.turn == chess.WHITE else 1}}
    if plateau.is_stalemate() or plateau.is_insufficient_material():
        return {"eval": {"cp": 0}}
    info = moteur.analyse(plateau, chess.engine.Limit(depth=profondeur))
    variante, copie = [], plateau.copy(stack=False)
    for coup in info.get("pv", [])[:longueur]:
        variante.append(copie.san(coup))
        copie.push(coup)
    resultat = {"eval": evaluation_blancs(info["score"])}
    if variante:
        resultat.update(meilleur=variante[0], meilleur_uci=info["pv"][0].uci(), variante=variante)
    return resultat


def analyser_partie(moteur, chemin, profondeur, longueur):
    """Évalue chaque position d'une partie. positions[0] est la position de départ."""
    with open(chemin, encoding="utf-8") as fichier:
        partie = chess.pgn.read_game(fichier)
    if partie is None or partie.errors:
        raise ValueError(f"PGN illisible : {chemin}")
    plateau = partie.board()
    positions = [{"fen": plateau.fen(), **evaluer(moteur, plateau, profondeur, longueur)}]
    for noeud in partie.mainline():
        san = plateau.san(noeud.move)
        plateau.push(noeud.move)
        position = {"fen": plateau.fen(), "san": san, "uci": noeud.move.uci()}
        if noeud.clock() is not None:
            position["pendule"] = noeud.clock()
        position.update(evaluer(moteur, plateau, profondeur, longueur))
        positions.append(position)
    return positions


def lire_arguments(config):
    analyseur = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    analyseur.add_argument("--stockfish", default=os.environ.get("STOCKFISH") or shutil.which("stockfish"),
                           help="chemin du binaire Stockfish (ou variable STOCKFISH)")
    analyseur.add_argument("--max", type=int, default=config["max_parties_par_execution"],
                           help="nombre maximal de parties à analyser")
    analyseur.add_argument("--profondeur", type=int, default=config["profondeur"])
    analyseur.add_argument("--processus", type=int, default=os.cpu_count() or 1,
                           help="nombre de moteurs en parallèle (un par partie)")
    analyseur.add_argument("--reanalyser", action="store_true",
                           help="reprendre aussi les parties analysées à une autre profondeur")
    return analyseur.parse_args()


def main():
    config = lire_config()
    args = lire_arguments(config)
    if not args.stockfish:
        sys.exit("Stockfish introuvable : utilise --stockfish ou la variable STOCKFISH.")

    def a_faire(ident):
        cache = DOSSIER_ANALYSES / f"{ident}.json"
        if not cache.exists():
            return True
        return args.reanalyser and lire_json(cache)["profondeur"] != args.profondeur

    parties = lire_json(INDEX_PARTIES, {"parties": {}})["parties"]
    restantes = [i for i in parties if a_faire(i)]
    restantes.sort(key=lambda i: parties[i]["fin"], reverse=True)  # les plus récentes d'abord
    selection = restantes[: max(0, args.max)]
    print(f"{len(restantes)} partie(s) à analyser, {len(selection)} pour cette exécution")
    if not selection:
        return 0

    debut = time.monotonic()
    limite = debut + config["duree_max_minutes"] * 60
    local = threading.local()  # un moteur Stockfish par fil d'exécution
    moteurs, verrou = [], threading.Lock()

    def ouvrir_moteur():
        local.moteur = chess.engine.SimpleEngine.popen_uci(args.stockfish, timeout=60)
        local.moteur.configure({"Threads": 1, "Hash": config["hash_mo_par_moteur"]})
        with verrou:
            moteurs.append(local.moteur)

    def traiter(ident):
        # Aucune nouvelle partie une fois le temps imparti écoulé : le travail fait est gardé.
        if time.monotonic() > limite:
            return None
        depart = time.monotonic()
        positions = analyser_partie(local.moteur, DOSSIER_PARTIES / parties[ident]["fichier"],
                                    args.profondeur, config["longueur_variante"])
        ecrire_json(DOSSIER_ANALYSES / f"{ident}.json", {
            "id": ident,
            "moteur": local.moteur.id["name"],
            "profondeur": args.profondeur,
            "positions": positions,
        })
        return len(positions) - 1, time.monotonic() - depart

    faites = echecs = 0
    try:
        with ThreadPoolExecutor(min(args.processus, len(selection)), initializer=ouvrir_moteur) as fils:
            taches = {fils.submit(traiter, ident): ident for ident in selection}
            for tache in as_completed(taches):
                ident = taches[tache]
                try:
                    bilan = tache.result()
                except ValueError as erreur:  # PGN invalide : on passe à la suivante
                    echecs += 1
                    print(f"ÉCHEC {ident} : {erreur}", flush=True)
                    continue
                if bilan:
                    faites += 1
                    print(f"[{faites}/{len(selection)}] {ident} : {bilan[0]} demi-coups en {bilan[1]:.0f} s", flush=True)
    finally:
        for moteur in moteurs:
            moteur.close()
    print(f"Terminé : {faites} partie(s) en {(time.monotonic() - debut) / 60:.1f} min, {echecs} échec(s)")
    return 1 if echecs and not faites else 0


if __name__ == "__main__":
    sys.exit(main())
