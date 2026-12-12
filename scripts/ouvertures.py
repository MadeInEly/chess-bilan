"""Nom français de la famille d'ouverture, à partir de l'adresse ECOUrl fournie par Chess.com."""

import re

# (début du nom anglais, nom français). Le préfixe le plus long l'emporte.
FAMILLES = {
    "Alapin-Sicilian-Defense": "Défense sicilienne",
    "Alekhines-Defense": "Défense Alekhine",
    "Amar-Opening": "Ouverture Amar",
    "Anderssen-Opening": "Ouverture Anderssen",
    "Barnes-Opening": "Ouverture Barnes",
    "Benko-Gambit": "Gambit Benko",
    "Benoni-Defense": "Défense Benoni",
    "Birds-Opening": "Ouverture Bird",
    "Bishops-Opening": "Partie du fou",
    "Blackmar-Diemer-Gambit": "Gambit Blackmar-Diemer",
    "Bogo-Indian-Defense": "Défense bogo-indienne",
    "Caro-Kann-Defense": "Défense Caro-Kann",
    "Catalan-Opening": "Ouverture catalane",
    "Center-Game": "Partie du centre",
    "Clemenz-Opening": "Ouverture Clemenz",
    "Closed-Sicilian-Defense": "Défense sicilienne",
    "Colle-System": "Système Colle",
    "Danish-Gambit": "Gambit danois",
    "Dutch-Defense": "Défense hollandaise",
    "Elephant-Gambit": "Gambit éléphant",
    "English-Opening": "Ouverture anglaise",
    "Englund-Gambit": "Gambit Englund",
    "Four-Knights-Game": "Partie des quatre cavaliers",
    "French-Defense": "Défense française",
    "Giuoco-Piano-Game": "Partie italienne",
    "Grob-Opening": "Ouverture Grob",
    "Grunfeld-Defense": "Défense Grünfeld",
    "Hungarian-Opening": "Ouverture hongroise",
    "Indian-Game": "Défenses indiennes",
    "Italian-Game": "Partie italienne",
    "Kadas-Opening": "Ouverture Kadas",
    "Kings-Fianchetto-Opening": "Fianchetto roi",
    "Kings-Gambit": "Gambit du roi",
    "Kings-Indian-Attack": "Attaque est-indienne",
    "Kings-Indian-Defense": "Défense est-indienne",
    "Kings-Pawn-Opening": "Ouverture du pion roi",
    "Latvian-Gambit": "Gambit letton",
    "London-System": "Système de Londres",
    "Mieses-Opening": "Ouverture Mieses",
    "Modern-Defense": "Défense moderne",
    "Nimzo-Indian-Defense": "Défense nimzo-indienne",
    "Nimzowitsch-Defense": "Défense Nimzowitsch",
    "Nimzowitsch-Larsen-Attack": "Attaque Nimzowitsch-Larsen",
    "Old-Benoni-Defense": "Défense Benoni",
    "Old-Indian-Defense": "Défense vieille-indienne",
    "Owens-Defense": "Défense Owen",
    "Petrovs-Defense": "Défense Petrov",
    "Philidor-Defense": "Défense Philidor",
    "Pirc-Defense": "Défense Pirc",
    "Polish-Opening": "Ouverture polonaise",
    "Ponziani-Opening": "Ouverture Ponziani",
    "Queens-Gambit": "Gambit de la dame",
    "Queens-Indian-Defense": "Défense ouest-indienne",
    "Queens-Pawn-Opening": "Ouverture du pion dame",
    "Queens-Pawn-Opening-Accelerated-London-System": "Système de Londres",
    "Reti-Opening": "Ouverture Réti",
    "Richter-Veresov-Attack": "Attaque Richter-Veresov",
    "Ruy-Lopez-Opening": "Partie espagnole",
    "Saragossa-Opening": "Ouverture de Saragosse",
    "Scandinavian-Defense": "Défense scandinave",
    "Scotch-Game": "Partie écossaise",
    "Semi-Slav-Defense": "Défense semi-slave",
    "Sicilian-Defense": "Défense sicilienne",
    "Slav-Defense": "Défense slave",
    "Sodium-Attack": "Attaque Durkin",
    "Tarrasch-Defense": "Défense Tarrasch",
    "Three-Knights-Opening": "Partie des trois cavaliers",
    "Trompowsky-Attack": "Attaque Trompowsky",
    "Van-Geet-Opening": "Ouverture Van Geet",
    "Van-t-Kruijs-Opening": "Ouverture Van 't Kruijs",
    "Vienna-Game": "Partie viennoise",
    "Ware-Opening": "Ouverture Ware",
}
_PREFIXES = sorted(FAMILLES, key=len, reverse=True)
INCONNUE = "Ouverture non identifiée"


def famille(eco_url):
    """'.../openings/Italian-Game-Two-Knights-4.Ng5' -> 'Partie italienne'."""
    nom = eco_url.rstrip("/").split("/")[-1]
    if not nom or nom == "Undefined":
        return INCONNUE
    for prefixe in _PREFIXES:
        if nom == prefixe or nom.startswith((prefixe + "-", prefixe + ".")):
            return FAMILLES[prefixe]
    # Ouverture absente de la table : on garde le nom d'origine, sans la suite de coups.
    return re.split(r"[-.]*\d+\.", nom)[0].replace("-", " ").strip() or INCONNUE
