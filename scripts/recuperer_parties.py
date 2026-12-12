"""Télécharge les parties publiques Chess.com et stocke les PGN bruts dans data/games/.

Les PGN sont enregistrés tels quels. Les informations que l'API donne en dehors du PGN
(cadence, date de fin...) vont dans data/games/index.json.
"""

import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

from commun import DOSSIER_PARTIES, INDEX_PARTIES, ecrire_json, lire_config, lire_json

API = "https://api.chess.com/pub/player/{pseudo}/games/archives"
USER_AGENT = "chess-bilan/1.0 (bilan personnel de parties ; script Python)"
TENTATIVES = 6


def telecharger(url):
    """GET JSON, avec des tentatives de plus en plus espacées (429, 5xx, réseau)."""
    requete = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for essai in range(1, TENTATIVES + 1):
        attente = 2**essai  # 2, 4, 8, 16, 32 secondes
        try:
            with urllib.request.urlopen(requete, timeout=30) as reponse:
                return json.load(reponse)
        except urllib.error.HTTPError as erreur:
            # Les autres erreurs 4xx (404, 403...) ne s'arrangent pas en réessayant.
            if erreur.code != 429 and erreur.code < 500:
                raise
            motif = f"HTTP {erreur.code}"
            delai = erreur.headers.get("Retry-After", "")
            if delai.isdigit():
                attente = max(attente, min(int(delai), 300))
        except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError) as erreur:
            motif = str(erreur)
        if essai < TENTATIVES:
            print(f"  {motif} : nouvelle tentative dans {attente} s")
            time.sleep(attente)
    raise RuntimeError(f"Échec après {TENTATIVES} tentatives : {url}")


def identifiant(url):
    """https://www.chess.com/game/live/123 -> '123' ; partie par correspondance -> 'daily-123'."""
    genre, numero = url.rstrip("/").split("/")[-2:]
    return f"daily-{numero}" if genre == "daily" else numero


def main():
    pseudo = lire_config()["pseudo"].lower()
    index = lire_json(INDEX_PARTIES, {"mois_complets": [], "parties": {}})
    parties = index["parties"]
    maintenant = datetime.now(timezone.utc)
    mois_courant = maintenant.strftime("%Y-%m")
    nouvelles = ignorees = 0

    # Les archives sont lues une par une : l'API limite surtout les requêtes parallèles.
    for url in telecharger(API.format(pseudo=pseudo))["archives"]:
        mois = "-".join(url.split("/")[-2:])
        if mois in index["mois_complets"]:
            continue
        print(f"Archive {mois}")
        for partie in telecharger(url).get("games", []):
            # Les variantes (Chess960, etc.) fausseraient les statistiques d'ouverture.
            if partie.get("rules") != "chess" or not partie.get("pgn"):
                ignorees += 1
                continue
            ident = identifiant(partie["url"])
            if ident in parties:
                continue
            fichier = f"{mois}/{ident}.pgn"
            chemin = DOSSIER_PARTIES / fichier
            chemin.parent.mkdir(parents=True, exist_ok=True)
            chemin.write_text(partie["pgn"], encoding="utf-8", newline="\n")
            parties[ident] = {
                "fichier": fichier,
                "url": partie["url"],
                "cadence": partie["time_class"],
                "classee": partie.get("rated", False),
                "fin": partie["end_time"],
            }
            nouvelles += 1
        # Un mois terminé ne changera plus : inutile de le redemander la prochaine fois.
        # (Deux jours de marge pour les parties à cheval sur la fin du mois.)
        if mois < mois_courant and maintenant.day > 2:
            index["mois_complets"].append(mois)
        # On enregistre après chaque mois pour ne rien perdre en cas de coupure.
        ecrire_json(INDEX_PARTIES, index, compact=False)
        time.sleep(0.5)

    print(f"{nouvelles} nouvelle(s) partie(s), {ignorees} variante(s) ignorée(s), {len(parties)} au total")


if __name__ == "__main__":
    sys.exit(main())
