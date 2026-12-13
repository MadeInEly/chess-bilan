// Stockfish dans le navigateur, pour évaluer les coups essayés dans le visualiseur.
//
// C'est le Stockfish officiel, compilé depuis ses sources par moteur/compiler.sh. Son réseau de
// neurones est lourd : il n'est téléchargé qu'à la demande, puis gardé par le navigateur.
import { Chess } from "../vendor/chess.js/chess.js";

const CACHE = "moteur-stockfish";
let module = null; // instance en marche
let chargement = null; // promesse du démarrage en cours
let recevoir = () => {}; // traite les lignes envoyées par Stockfish
let file = Promise.resolve(); // une seule analyse à la fois
let generation = 0; // augmente à chaque annulation : les analyses plus anciennes s'arrêtent
const resultats = new Map(); // position et profondeur -> évaluation déjà faite

export class Annulee extends Error {}
export const pret = () => module !== null;

/**
 * Isole la page pour autoriser les threads (voir sw.js). Le service worker n'agit qu'au
 * chargement suivant : à la première visite, on recharge donc la page une fois.
 */
export async function isoler() {
  if (self.crossOriginIsolated || !navigator.serviceWorker) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    if (sessionStorage.getItem("isolation")) return; // déjà essayé : ne pas boucler
    sessionStorage.setItem("isolation", "1");
    location.reload();
  } catch { /* le site marche sans ; seul l'essai de coups avec Stockfish est indisponible */ }
}

let infos = null;
async function lireInfos() {
  if (infos) return infos;
  const reponse = await fetch("moteur/version.json", { cache: "no-cache" });
  if (!reponse.ok) throw new Error("Le moteur n'est pas disponible sur le site pour le moment");
  return (infos = await reponse.json());
}

/** { taille en octets, enCache : déjà téléchargé } */
export async function etatMoteur() {
  const { dossier, taille } = await lireInfos();
  let enCache = false;
  try { enCache = Boolean(await (await caches.open(CACHE)).match(`moteur/${dossier}/stockfish.data.gz`)); } catch { /* cache bloqué */ }
  return { taille, enCache };
}

/** Télécharge le réseau (ou le relit dans le cache) et le décompresse. */
async function lireReseau({ dossier, taille }, progression) {
  const adresse = `moteur/${dossier}/stockfish.data.gz`;
  let cache = null;
  try { cache = await caches.open(CACHE); } catch { /* navigation privée : pas de cache */ }
  let blob = await (await cache?.match(adresse))?.blob();
  if (!blob) {
    const reponse = await fetch(adresse);
    if (!reponse.ok) throw new Error("Le téléchargement de Stockfish a échoué");
    const morceaux = [], lecteur = reponse.body.getReader();
    for (let recu = 0; ;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      morceaux.push(value);
      recu += value.length;
      progression(Math.min(1, recu / taille));
    }
    blob = new Blob(morceaux);
    try {
      for (const ancienne of await cache.keys()) await cache.delete(ancienne); // version précédente
      await cache.put(adresse, new Response(blob));
    } catch { /* espace insuffisant : il faudra le retélécharger */ }
  }
  progression(1);
  return new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

const envoyer = (ligne) => module.ccall("commande", null, ["string"], [ligne]);

/** Envoie des commandes et attend la ligne qui commence par `fin`. */
function dialoguer(commandes, fin, surLigne = () => {}) {
  return new Promise((fini) => {
    recevoir = (ligne) => {
      surLigne(ligne);
      if (ligne.startsWith(fin)) fini(ligne);
    };
    commandes.forEach(envoyer);
  });
}

/** Démarre Stockfish. `progression` reçoit l'avancement du téléchargement, de 0 à 1. */
export function demarrer(progression = () => {}) {
  chargement ??= (async () => {
    if (!self.crossOriginIsolated) {
      throw new Error("Ce navigateur bloque Stockfish ici. Recharge la page ; en navigation privée, ouvre une fenêtre normale");
    }
    const version = await lireInfos();
    const reseau = await lireReseau(version, progression);
    const { default: Stockfish } = await import(`../moteur/${version.dossier}/stockfish.js`);
    module = await Stockfish({
      getPreloadedPackage: () => reseau,
      print: (ligne) => recevoir(ligne),
      printErr: (ligne) => console.warn("Stockfish :", ligne),
    });
    // La moitié des cœurs au plus, pour que la page et l'appareil restent fluides.
    const threads = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
    await dialoguer(["uci", `setoption name Threads value ${threads}`, "setoption name Hash value 32", "isready"], "readyok");
  })().catch((erreur) => {
    module = chargement = null; // permet de réessayer
    throw erreur;
  });
  return chargement;
}

/** Abandonne l'analyse en cours et celles qui attendent. */
export function annuler() {
  generation++;
  if (module) envoyer("stop");
}

/** « info depth 12 ... score cp 34 ... pv e2e4 » -> évaluation du point de vue des Blancs. */
function lireLigne(ligne, fen) {
  const trouve = ligne.match(/^info depth (\d+) .*?score (cp|mate) (-?\d+) (?!lowerbound|upperbound).*? pv (.+)$/);
  if (!trouve) return null;
  const [, profondeur, genre, valeur, pv] = trouve;
  const points = (fen.split(" ")[1] === "w" ? 1 : -1) * Number(valeur);
  return { profondeur: Number(profondeur), eval: genre === "mate" ? { mat: points } : { cp: points }, pv: pv.split(" ") };
}

/**
 * Évalue une position, sous la même forme que scripts/analyser.py :
 * { eval, meilleur, meilleur_uci, variante }. `suivi` reçoit les évaluations provisoires.
 */
export function evaluer(fen, profondeur, suivi = () => {}) {
  const jeu = new Chess(fen);
  if (jeu.isCheckmate()) return Promise.resolve({ eval: { mat: jeu.turn() === "w" ? -1 : 1 } });
  if (jeu.isStalemate() || jeu.isInsufficientMaterial()) return Promise.resolve({ eval: { cp: 0 } });
  const cle = `${fen}|${profondeur}`;
  if (resultats.has(cle)) return Promise.resolve(resultats.get(cle));

  const mienne = generation;
  const tache = file.then(async () => {
    if (mienne !== generation) throw new Annulee();
    if (resultats.has(cle)) return resultats.get(cle);
    let derniere = null;
    await dialoguer([`position fen ${fen}`, `go depth ${profondeur}`], "bestmove", (ligne) => {
      const info = lireLigne(ligne, fen);
      if (info) suivi((derniere = info));
    });
    if (mienne !== generation) throw new Annulee();
    if (!derniere) throw new Error("Stockfish n'a pas pu évaluer cette position");
    const variante = derniere.pv.slice(0, 5).map((uci) =>
      jeu.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    const resultat = { eval: derniere.eval, meilleur: variante[0], meilleur_uci: derniere.pv[0], variante };
    resultats.set(cle, resultat);
    return resultat;
  });
  file = tache.catch(() => {}); // une analyse annulée ou ratée ne bloque pas les suivantes
  return tache;
}
