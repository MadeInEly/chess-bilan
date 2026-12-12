// Tableau de bord, ouvertures et phases de jeu.
import { barreResultats, barres, courbeElo } from "../graphiques.js";
import { CADENCES, PHASES, avancement, choixCadence, h, nombre, pluriel, pourcent } from "../outils.js";

// La cadence choisie est gardée quand on passe d'une page de bilan à l'autre.
let cadence = "toutes";

/** Affiche une page de bilan et la redessine quand la cadence change. */
function avecCadence(donnees, page, titre, contenu) {
  const dessiner = () => page.replaceChildren(
    h("h1", {}, titre), avancement(donnees),
    choixCadence(donnees, cadence, (c) => { cadence = c; dessiner(); }),
    ...contenu(cadence));
  dessiner();
}

const chiffre = (nom, valeur, detail) => h("div", {}, h("dt", {}, nom), h("dd", {}, valeur, detail && h("small", {}, detail)));

export function tableauDeBord(donnees, page) {
  avecCadence(donnees, page, "Tableau de bord", (c) => {
    const total = donnees.bilan[c];
    const elos = Object.entries(donnees.elo).filter(([nom, points]) => points.length > 1 && (c === "toutes" || c === nom));
    return [
      h("section.bloc", {}, h("h2", {}, pluriel(total.parties, "partie")), barreResultats(total)),
      h("section.bloc", {}, h("h2", {}, "Qualité de jeu, en moyenne par partie"),
        h("dl.chiffres", {},
          chiffre("Précision", pourcent(total.precision), `sur ${pluriel(total.analysees, "partie")}`),
          chiffre("Gaffes", nombre(total.par_partie.gaffe, 1)),
          chiffre("Erreurs", nombre(total.par_partie.erreur, 1)),
          chiffre("Imprécisions", nombre(total.par_partie.imprecision, 1)))),
      elos.length ? h("section", {},
        h("h2", {}, "Évolution de l'Elo"),
        h("p.note", {}, "Parties classées, à intervalle régulier : l'espace entre deux points ne représente pas une durée."),
        h("div.duo", {}, elos.map(([nom, points]) => {
          const ecart = points.at(-1)[1] - points[0][1];
          return h("div.bloc", {}, h("h2", {}, `${CADENCES[nom]} : ${points.at(-1)[1]}`),
            h("p.note", {}, `${ecart >= 0 ? "+" : "−"}${Math.abs(ecart)} depuis la première des ${points.length} parties, record ${Math.max(...points.map((p) => p[1]))}`),
            courbeElo(points, CADENCES[nom]));
        }))) : "",
    ];
  });
}

export function ouvertures(donnees, page) {
  avecCadence(donnees, page, "Ouvertures", (c) =>
    [["blancs", "Avec les Blancs"], ["noirs", "Avec les Noirs"]].map(([couleur, titre]) => {
      const lignes = donnees.ouvertures[c][couleur];
      const corps = h("tbody");
      const remplir = (n) => corps.replaceChildren(...lignes.slice(0, n).map((o) => h("tr", {},
        h("td", {}, o.nom), h("td.num", {}, nombre(o.parties)),
        h("td.secondaire", {}, barreResultats(o, true)),
        h("td.num", {}, pourcent(o.taux_victoire, 0)), h("td.num", {}, pourcent(o.precision)))));
      remplir(10);
      const plus = h("button.bouton", { type: "button", hidden: lignes.length <= 10, onclick: () => { remplir(lignes.length); plus.hidden = true; } },
        `Afficher les ${lignes.length} ouvertures`);
      return h("section.bloc", {}, h("h2", {}, titre),
        lignes.length ? h("div.tableau", {}, h("table", {}, h("thead", {}, h("tr", {},
          h("th", {}, "Ouverture"), h("th.num", {}, "Parties"), h("th.secondaire", {}, "Résultats"),
          h("th.num", {}, "Victoires"), h("th.num", {}, "Précision"))), corps)) : h("p.note", {}, "Aucune partie."),
        plus);
    }));
}

export function phasesDeJeu(donnees, page) {
  avecCadence(donnees, page, "Phases de jeu", (c) => {
    const phases = donnees.bilan[c].phases;
    const jouees = Object.keys(PHASES).filter((p) => phases[p].coups);
    if (!jouees.length) return [h("p", {}, "Aucune partie analysée dans cette cadence pour le moment.")];
    const faible = jouees.reduce((a, b) => (phases[b].precision < phases[a].precision ? b : a));
    return [
      h("section.bloc", {}, h("h2", {}, "Précision moyenne de mes coups"),
        barres(Object.entries(PHASES).map(([cle, nom]) => ({ nom, valeur: phases[cle].precision }))),
        jouees.length > 1 && h("p", {}, "Phase la moins précise : ", h("b", {}, PHASES[faible].toLowerCase()),
          `, avec ${nombre(phases[faible].gaffes_pour_100, 1)} gaffes pour 100 coups.`)),
      h("section.bloc", {}, h("div.tableau", {}, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Phase"), h("th.num", {}, "Coups joués"), h("th.num", {}, "Fautes / 100"), h("th.num", {}, "Gaffes / 100"))),
        h("tbody", {}, Object.entries(PHASES).map(([cle, nom]) => h("tr", {}, h("td", {}, nom),
          h("td.num", {}, nombre(phases[cle].coups)), h("td.num", {}, nombre(phases[cle].fautes_pour_100, 1)),
          h("td.num", {}, nombre(phases[cle].gaffes_pour_100, 1)))))))),
      h("p.note", {}, "Fautes et gaffes pour 100 coups joués ; les fautes regroupent imprécisions, erreurs et gaffes. Le milieu de partie commence quand le développement est fait ou qu'il reste 10 pièces (sans les rois ni les pions), la finale à 6 pièces."),
    ];
  });
}
