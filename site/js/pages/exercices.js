// Mes pires moments : rejouer la position et trouver le coup que Stockfish attendait.
import { cleGaffe, rejouer } from "../exercice.js";
import { CADENCES, PHASES, date, h } from "../outils.js";

const STOCKAGE = "exercices-reussis";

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
  const exo = liste[n], partie = donnees.parties.find((p) => p.id === exo.partie), reussis = lireReussis();
  const total = h("h2");
  const lien = (i, texte) => h("a.bouton", { href: `#/exercices/${i + 1}` }, texte);
  const numeros = liste.map((e, i) => h("a.bouton", { href: `#/exercices/${i + 1}`, "aria-current": i === n && "true" }, String(i + 1)));
  const marquer = () => {
    liste.forEach((e, i) => {
      const fait = reussis.has(cleGaffe(e));
      numeros[i].classList.toggle("reussi", fait);
      numeros[i].setAttribute("aria-label", `Exercice ${i + 1}${fait ? ", réussi" : ""}`);
    });
    total.textContent = `Réussis : ${liste.filter((e) => reussis.has(cleGaffe(e))).length} sur ${liste.length}`;
  };
  const exercice = rejouer({ donnees, signal,
    reussi: () => {
      reussis.add(cleGaffe(exo));
      enregistrer(reussis);
      marquer();
    },
    fini: () => exercice.message.append(h("button.bouton", { type: "button", onclick: () => exercice.poser(exo) }, "Recommencer")),
  });

  page.replaceChildren(
    h("h1", {}, "Mes pires moments"),
    h("p.note", {}, `Mes ${liste.length} plus grosses gaffes, de la plus coûteuse à la moins coûteuse. Trouve le coup que j'aurais dû jouer. `,
      h("a", { href: "#/revision" }, "Réviser toutes mes gaffes")),
    h("div.partie", {},
      h("div", {}, exercice.echiquier, h("div.navigation", { style: "padding-left:0" },
        n > 0 && lien(n - 1, "Précédent"), n < liste.length - 1 && lien(n + 1, "Suivant"),
        h("button.bouton", { type: "button", onclick: exercice.solution }, "Voir la solution"))),
      h("div", {}, exercice.message,
        h("div.bloc", {}, h("h2", {}, `Exercice ${n + 1}`),
          h("p", {}, `Contre ${partie.adversaire}, ${CADENCES[partie.cadence].toLowerCase()}, ${date(partie.fin)}. ${PHASES[exo.phase]}, coup ${Math.ceil(exo.demi_coup / 2)}.`),
          h("a", { href: `#/partie/${exo.partie}/${exo.demi_coup}` }, "Revoir toute la partie")),
        h("div.bloc", {}, total, h("div.numeros", {}, numeros)))));
  marquer();
  exercice.poser(exo);
}
