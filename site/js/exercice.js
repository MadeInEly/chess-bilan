// Rejouer une gaffe : l'échiquier, le jugement de la réponse et la solution.
// Partagé par « Pires moments » et « Révision ».
import { Chessground } from "../vendor/chessground/chessground.min.js";
import { Essai, choisirPromotion, coupsLegaux } from "./essai.js";
import { CLASSES, evaluation, francais, h, suite } from "./outils.js";
import { cases, trait } from "./pages/partie.js";

export const cleGaffe = (e) => `${e.partie}/${e.demi_coup}`;

/**
 * Renvoie { echiquier, message, poser(gaffe), solution() }.
 * `rate` est appelé à chaque mauvaise réponse (ou si on demande la solution), `reussi` quand un bon coup
 * est trouvé, `fini` dès que la solution est affichée.
 */
export function rejouer({ donnees, signal, reussi = () => {}, rate = () => {}, fini = () => {} }) {
  const echiquier = h("div.echiquier"), message = h("div.bloc.explication", { "aria-live": "polite" });
  let plateau, exo, camp;
  let essai = null; // coup en cours de vérification par Stockfish
  let enSuspens = false; // réponse que Stockfish n'a pas pu vérifier : ratée, sauf s'il finit par l'accepter
  let remise; // minuterie qui remet la position en place après un mauvais essai
  signal.addEventListener("abort", arreter);

  function arreter() {
    clearTimeout(remise);
    essai?.fermer();
    essai = null;
  }
  const dire = (titre, ...textes) => message.replaceChildren(h("p.titre-coup", {}, titre), ...textes);

  function poser(gaffe) {
    arreter();
    exo = gaffe;
    camp = trait(exo.fen);
    enSuspens = false;
    installer();
    dire(camp === "white" ? "Aux Blancs de jouer" : "Aux Noirs de jouer", h("p", {}, "Joue le meilleur coup sur l'échiquier."),
      h("p.note", {}, `Évaluation : ${evaluation(exo.eval_avant)} (positif : avantage aux Blancs).`));
  }

  function installer() {
    clearTimeout(remise);
    // Créé seulement maintenant : l'échiquier doit être dans la page pour connaître sa taille.
    plateau ??= Chessground(echiquier, { animation: { duration: 180 }, premovable: { enabled: false },
      movable: { free: false, events: { after: essayer } } });
    plateau.set({ fen: exo.fen, orientation: camp, turnColor: camp, lastMove: cases(exo.dernier_coup),
      movable: { color: camp, dests: coupsLegaux(exo.fen) },
      drawable: { enabled: false, visible: true, autoShapes: [] } });
  }
  const reessayer = () => { remise = setTimeout(installer, 600); };

  async function essayer(orig, dest) {
    arreter();
    if (enSuspens) rate(exo);
    enSuspens = false;
    // Une promotion est comparée sur ses cases : la pièce choisie est celle de Stockfish.
    if (orig + dest === exo.meilleur_uci.slice(0, 4)) {
      reussi(exo);
      return solution(`Bravo, c'était ${francais(exo.meilleur)}`);
    }
    if (orig + dest === exo.joue_uci.slice(0, 4)) {
      rate(exo);
      dire("C'est le coup joué dans la partie !", h("p", {},
        exo.punition.length ? `La meilleure réponse adverse : ${suite(exo.punition, exo.demi_coup + 1)}. Essaie autre chose.` : "Essaie autre chose."));
      return reessayer();
    }
    const gaffe = exo, promotion = await choisirPromotion(exo.fen, orig, dest);
    if (signal.aborted || gaffe !== exo) return;
    if (promotion === null) return installer();
    verifier(orig + dest + promotion);
  }

  /** Un autre coup que celui de Stockfish peut être bon aussi : on le lui demande. */
  function verifier(uci) {
    const celui = new Essai({
      racine: { fen: exo.fen, eval: exo.eval_avant, meilleur_uci: exo.meilleur_uci }, coups: [uci], demiCoup: exo.demi_coup - 1,
      profondeur: donnees.profondeurs.at(-1) ?? 18, seuils: donnees.seuils, afficher: () => { if (essai === celui) suivre(); },
    });
    essai = celui;
    celui.progres.textContent = "Stockfish vérifie ton coup…";
    suivre();
    celui.evaluer();
  }

  function suivre() {
    const coup = essai.position, nom = francais(coup.san);
    if (!coup.classe) {
      if (essai.telechargement || essai.erreur) {
        // Sans Stockfish, on ne sait pas juger ce coup : on peut le lui faire vérifier ou en chercher un autre.
        enSuspens = true;
        dire(`${nom} n'est pas le coup attendu`, h("p", {}, "Il est peut-être bon aussi. Essaie autre chose, ou fais-le vérifier."), ...essai.attente());
        return reessayer();
      }
      clearTimeout(remise);
      plateau.set({ movable: { color: undefined } }); // on attend le verdict
      return dire(nom, ...essai.attente());
    }
    enSuspens = false;
    if (coup.perte < donnees.seuils.imprecision) {
      reussi(exo);
      return solution(`Bien vu, ${nom} marche aussi`);
    }
    rate(exo);
    dire(`${nom} : ${CLASSES[coup.classe].nom.toLowerCase()}`,
      h("p", {}, `Ce coup coûte ${Math.round(coup.perte)} points de chances de gain.`,
        coup.variante?.length ? ` La meilleure réponse adverse : ${suite(coup.variante, exo.demi_coup + 1)}.` : "", " Essaie autre chose."));
    reessayer();
  }

  /** Affiche la réponse. Sans titre : on l'a demandée sans avoir trouvé. */
  function solution(titre) {
    arreter();
    if (!titre) rate(exo);
    const [orig, dest] = cases(exo.meilleur_uci), [orig2, dest2] = cases(exo.joue_uci);
    plateau.set({ fen: exo.fen, turnColor: camp, lastMove: [], movable: { color: undefined, dests: new Map() },
      drawable: { enabled: false, visible: true, autoShapes: [{ orig: orig2, dest: dest2, brush: "red" }, { orig, dest, brush: "green" }] } });
    dire(titre || `Le bon coup : ${francais(exo.meilleur)}`,
      h("p", {}, "Ligne principale : ", suite(exo.variante, exo.demi_coup), ` (${evaluation(exo.eval_avant)}).`),
      h("p", {}, `Dans la partie : ${suite([exo.joue], exo.demi_coup)} (${evaluation(exo.eval_apres)}), soit ${Math.round(exo.perte)} points de chances de gain perdus.`));
    fini(exo);
  }

  return { echiquier, message, poser, solution: () => solution() };
}
