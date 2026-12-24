"""Chemins, configuration et petites fonctions partagées par tous les scripts."""

import json
import os
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
DOSSIER_PARTIES = RACINE / "data" / "games"
DOSSIER_ANALYSES = RACINE / "data" / "analysis"
DOSSIER_SITE_DATA = RACINE / "site" / "data"
LECONS = RACINE / "site" / "lecons" / "ouvertures.json"
INDEX_PARTIES = DOSSIER_PARTIES / "index.json"


def lire_json(chemin, defaut=None):
    """Lit un fichier JSON ; renvoie `defaut` si le fichier n'existe pas."""
    if not chemin.exists():
        return defaut
    return json.loads(chemin.read_text(encoding="utf-8"))


def ecrire_json(chemin, donnees, compact=True):
    """Écrit un JSON de façon atomique : un arrêt brutal ne laisse pas de fichier tronqué."""
    chemin.parent.mkdir(parents=True, exist_ok=True)
    options = {"separators": (",", ":")} if compact else {"indent": 1}
    texte = json.dumps(donnees, ensure_ascii=False, **options) + "\n"
    temporaire = chemin.with_name(chemin.name + ".tmp")
    temporaire.write_text(texte, encoding="utf-8", newline="\n")
    os.replace(temporaire, chemin)


def lire_config():
    return lire_json(RACINE / "config.json")
