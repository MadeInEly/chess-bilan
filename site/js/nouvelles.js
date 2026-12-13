// Récupère dans le navigateur les parties jouées depuis la dernière mise à jour du site.
//
// L'API publique de Chess.com autorise les appels depuis n'importe quelle page. Les parties
// trouvées s'ajoutent à la liste sans toucher aux autres, et restent dans le navigateur
// (localStorage) jusqu'à ce que GitHub Actions les ait analysées et intégrées au site.

const STOCKAGE = "nouvelles-parties";

// Même vocabulaire que motif_fin() dans scripts/generer_site.py.
const MOTIFS = {
  checkmated: "échec et mat", resigned: "abandon", abandoned: "partie quittée", timeout: "au temps",
  insufficient: "matériel insuffisant", timevsinsufficient: "matériel insuffisant", agreed: "accord mutuel",
  repetition: "répétition", stalemate: "pat", "50move": "règle des 50 coups",
};
const NULLES = ["insufficient", "timevsinsufficient", "agreed", "repetition", "stalemate", "50move"];

/** Même identifiant que scripts/recuperer_parties.py : c'est lui qui évite les doublons. */
function identifiant(url) {
  const [genre, numero] = url.split("/").slice(-2);
  return genre === "daily" ? `daily-${numero}` : numero;
}

/** Famille d'ouverture en français ; `familles` vient de scripts/ouvertures.py. */
function famille(adresse, familles) {
  const nom = (adresse ?? "").split("/").pop();
  const prefixe = Object.keys(familles)
    .filter((p) => nom === p || nom.startsWith(`${p}-`) || nom.startsWith(`${p}.`))
    .sort((a, b) => b.length - a.length)[0];
  return prefixe ? familles[prefixe] : "Ouverture non identifiée";
}

/** Partie de l'API -> même forme que les parties de summary.json, sans analyse. */
function convertir(partie, donnees) {
  const blancs = partie.white.username.toLowerCase() === donnees.pseudo.toLowerCase();
  const [moi, lui] = blancs ? [partie.white, partie.black] : [partie.black, partie.white];
  const resultat = moi.result === "win" ? "victoire" : NULLES.includes(moi.result) ? "nulle" : "defaite";
  return {
    id: identifiant(partie.url),
    url: partie.url,
    fin: partie.end_time,
    cadence: partie.time_class,
    classee: partie.rated,
    couleur: blancs ? "blancs" : "noirs",
    resultat,
    motif: MOTIFS[resultat === "victoire" ? lui.result : moi.result] ?? "",
    elo: moi.rating,
    adversaire: lui.username,
    elo_adversaire: lui.rating,
    ouverture: famille(partie.eco, donnees.familles),
    analysee: false,
    precision: null,
  };
}

/** Ajoute les parties absentes de la liste et renvoie leur nombre. */
function ajouter(donnees, parties) {
  const connues = new Set(donnees.parties.map((p) => p.id));
  const nouvelles = parties.filter((p) => !connues.has(p.id));
  donnees.parties = [...nouvelles, ...donnees.parties].sort((a, b) => b.fin - a.fin);
  return nouvelles.length;
}

/**
 * Charge les données du site dans `donnees`, puis y remet les parties en attente.
 * `version` contourne les caches après une analyse.
 */
export async function charger(donnees, version) {
  const reponse = await fetch(`data/summary.json${version ? `?v=${version}` : ""}`, { cache: "no-cache" });
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  Object.assign(donnees, await reponse.json());
  donnees.publiees = new Set(donnees.parties.map((p) => p.id)); // parties présentes dans le site
  restaurer(donnees);
}

/** Remet les parties déjà récupérées dans ce navigateur. */
function restaurer(donnees) {
  try {
    ajouter(donnees, JSON.parse(localStorage.getItem(STOCKAGE)) ?? []);
    memoriser(donnees); // oublie celles que le site contient désormais
  } catch { /* stockage bloqué ou illisible : on garde les données du site */ }
}

function memoriser(donnees) {
  const enAttente = donnees.parties.filter((p) => !donnees.publiees.has(p.id));
  try { localStorage.setItem(STOCKAGE, JSON.stringify(enAttente)); } catch { /* valable pour cette visite */ }
}

async function lire(url) {
  const reponse = await fetch(url, { cache: "no-store" });
  if (reponse.status === 429) throw new Error("Chess.com reçoit trop de demandes, réessaie dans une minute");
  if (!reponse.ok) throw new Error(`Chess.com a répondu avec l'erreur ${reponse.status}`);
  return reponse.json();
}

/** Interroge Chess.com et ajoute les parties manquantes à `donnees`. Renvoie leur nombre. */
export async function actualiser(donnees) {
  // Seuls les mois à partir de la dernière partie publiée peuvent contenir du nouveau.
  const derniere = Math.max(0, ...donnees.parties.filter((p) => donnees.publiees.has(p.id)).map((p) => p.fin));
  const depuis = new Date(derniere * 1000).toISOString().slice(0, 7);
  const { archives } = await lire(`https://api.chess.com/pub/player/${encodeURIComponent(donnees.pseudo.toLowerCase())}/games/archives`);
  const trouvees = [];
  for (const url of archives.filter((a) => a.split("/").slice(-2).join("-") >= depuis)) {
    const { games } = await lire(url);
    trouvees.push(...games.filter((g) => g.rules === "chess" && g.pgn).map((g) => convertir(g, donnees)));
  }
  const nombre = ajouter(donnees, trouvees);
  memoriser(donnees);
  return nombre;
}
