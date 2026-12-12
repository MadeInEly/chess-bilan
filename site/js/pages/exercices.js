// Mes pires moments : rejouer la position et trouver le coup que Stockfish attendait.
import { Chessground } from "../../vendor/chessground/chessground.min.js";
import { CADENCES, PHASES, date, evaluation, francais, h, suite } from "../outils.js";
import { cases, trait } from "./partie.js";

const STOCKAGE = "exercices-reussis";
const cle = (e) => `${e.partie}/${e.demi_coup}`;

function lireReussis() {
  try { return new Set(JSON.parse(localStorage.getItem(STOCKAGE)) ?? []); } catch { return new Set(); }
}
function enregistrer(reussis) {
  try { localStorage.setItem(STOCKAGE, JSON.stringify([...reussis])); } catch { /* stockage bloqué : tant pis */ }
}

export function exercices(donnees, page, [numero], signal) {
  const liste = donnees.pires_moments;
  if (!liste.length) {
    page.replaceChildren(h("h1", {}, "Mes pires moments"), h("p", {}, "Aucune gaffe trouvée dans les parties analysées."));
    return;
  }
  const n = Math.max(0, Math.min(liste.length - 1, (Number(numero) || 1) - 1));
  const exo = liste[n], partie = donnees.parties.find((p) => p.id === exo.partie);
  const camp = trait(exo.fen), reussis = lireReussis();
  let remise; // minuterie qui remet la position en place après un mauvais essai
  signal.addEventListener("abort", () => clearTimeout(remise));

  const echiquier = h("div.echiquier"), message = h("div.bloc.explication", { "aria-live": "polite" });
  const total = h("h2");
  const lien = (i, texte) => h("a.bouton", { href: `#/exercices/${i + 1}` }, texte);
  const numeros = liste.map((e, i) => h("a.bouton", { href: `#/exercices/${i + 1}`, "aria-current": i === n && "true" }, String(i + 1)));
  const marquer = () => {
    liste.forEach((e, i) => {
      const fait = reussis.has(cle(e));
      numeros[i].classList.toggle("reussi", fait);
      numeros[i].setAttribute("aria-label", `Exercice ${i + 1}${fait ? ", réussi" : ""}`);
    });
    total.textContent = `Réussis : ${liste.filter((e) => reussis.has(cle(e))).length} sur ${liste.length}`;
  };

  page.replaceChildren(
    h("h1", {}, "Mes pires moments"),
    h("p.note", {}, `Mes ${liste.length} plus grosses gaffes, de la plus coûteuse à la moins coûteuse. Trouve le coup que j'aurais dû jouer.`),
    h("div.partie", {},
      h("div", {}, echiquier, h("div.navigation", { style: "padding-left:0" },
        n > 0 && lien(n - 1, "Précédent"), n < liste.length - 1 && lien(n + 1, "Suivant"),
        h("button.bouton", { type: "button", onclick: () => solution(false) }, "Voir la solution"))),
      h("div", {}, message,
        h("div.bloc", {}, h("h2", {}, `Exercice ${n + 1}`),
          h("p", {}, `Contre ${partie.adversaire}, ${CADENCES[partie.cadence].toLowerCase()}, ${date(partie.fin)}. ${PHASES[exo.phase]}, coup ${Math.ceil(exo.demi_coup / 2)}.`),
          h("a", { href: `#/partie/${exo.partie}/${exo.demi_coup}` }, "Revoir toute la partie")),
        h("div.bloc", {}, total, h("div.numeros", {}, numeros)))));
  marquer();

  const plateau = Chessground(echiquier, { orientation: camp, animation: { duration: 180 }, premovable: { enabled: false },
    movable: { free: false, events: { after: essayer } } });

  function installer() {
    clearTimeout(remise);
    plateau.set({ fen: exo.fen, turnColor: camp, lastMove: cases(exo.dernier_coup),
      movable: { color: camp, dests: new Map(Object.entries(exo.legaux)) },
      drawable: { enabled: false, visible: true, autoShapes: [] } });
  }

  const dire = (titre, ...textes) => message.replaceChildren(h("p.titre-coup", {}, titre), ...textes);

  function essayer(orig, dest) {
    // Une promotion est comparée sur ses cases : la pièce choisie est celle de Stockfish.
    if (orig + dest === exo.meilleur_uci.slice(0, 4)) {
      reussis.add(cle(exo));
      enregistrer(reussis);
      marquer();
      solution(true);
      return;
    }
    if (orig + dest === exo.joue_uci.slice(0, 4)) {
      dire("C'est le coup joué dans la partie !", h("p", {},
        exo.punition.length ? `La meilleure réponse adverse : ${suite(exo.punition, exo.demi_coup + 1)}. Essaie autre chose.` : "Essaie autre chose."));
    } else {
      dire("Ce n'est pas le choix de Stockfish", h("p", {}, "Essaie encore, ou regarde la solution."));
    }
    remise = setTimeout(installer, 600);
  }

  function solution(trouvee) {
    clearTimeout(remise);
    const [orig, dest] = cases(exo.meilleur_uci), [orig2, dest2] = cases(exo.joue_uci);
    plateau.set({ fen: exo.fen, turnColor: camp, lastMove: [], movable: { color: undefined, dests: new Map() },
      drawable: { enabled: false, visible: true, autoShapes: [{ orig: orig2, dest: dest2, brush: "red" }, { orig, dest, brush: "green" }] } });
    dire(trouvee ? `Bravo, c'était ${francais(exo.meilleur)}` : `Le bon coup : ${francais(exo.meilleur)}`,
      h("p", {}, "Ligne principale : ", suite(exo.variante, exo.demi_coup), ` (${evaluation(exo.eval_avant)}).`),
      h("p", {}, `Dans la partie : ${suite([exo.joue], exo.demi_coup)} (${evaluation(exo.eval_apres)}), soit ${Math.round(exo.perte)} points de chances de gain perdus.`),
      h("button.bouton", { type: "button", onclick: () => { installer(); consigne(); } }, "Recommencer"));
  }

  function consigne() {
    dire(camp === "white" ? "Aux Blancs de jouer" : "Aux Noirs de jouer", h("p", {}, "Joue le meilleur coup sur l'échiquier."),
      h("p.note", {}, `Évaluation : ${evaluation(exo.eval_avant)} (positif : avantage aux Blancs).`));
  }

  installer();
  consigne();
}
