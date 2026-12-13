// Liste filtrable et triable de toutes les parties.
import { boutonAnalyser } from "../analyse.js";
import { actualiser } from "../nouvelles.js";
import { CADENCES, RESULTATS, avancement, date, h, nombre, pluriel, pourcent } from "../outils.js";

const PAS = 50;
// Conservé en mémoire : on retrouve ses filtres en revenant d'une partie.
const filtres = { cadence: "", couleur: "", resultat: "", depuis: "", jusqua: "", tri: "recentes" };

const TRIS = {
  recentes: ["Plus récentes", (a, b) => b.fin - a.fin],
  anciennes: ["Plus anciennes", (a, b) => a.fin - b.fin],
  meilleures: ["Précision décroissante", (a, b) => parPrecision(a, b, -1)],
  pires: ["Précision croissante", (a, b) => parPrecision(a, b, 1)],
};

/** Les parties sans précision (pas encore analysées) vont toujours à la fin. */
function parPrecision(a, b, sens) {
  if (a.precision === null || b.precision === null) return (a.precision === null) - (b.precision === null);
  return sens * (a.precision - b.precision);
}

function selection(parties) {
  const depuis = filtres.depuis ? new Date(`${filtres.depuis}T00:00`) / 1000 : 0;
  const jusqua = filtres.jusqua ? new Date(`${filtres.jusqua}T23:59:59`) / 1000 : Infinity;
  return parties
    .filter((p) => ["cadence", "couleur", "resultat"].every((c) => !filtres[c] || p[c] === filtres[c]))
    .filter((p) => p.fin >= depuis && p.fin <= jusqua)
    .sort(TRIS[filtres.tri][1]);
}

function ligne(p) {
  const adversaire = `${p.adversaire}${p.elo_adversaire ? ` (${p.elo_adversaire})` : ""}`;
  return h("tr", {},
    h("td", {}, h(`span.resultat.r-${p.resultat}`, {}, RESULTATS[p.resultat]), h("div.note", {}, p.motif)),
    h("td", {}, h("a", { href: p.analysee ? `#/partie/${p.id}` : p.url }, adversaire),
      h("div.note", {}, `${p.couleur === "blancs" ? "Blancs" : "Noirs"} · ${p.ouverture}`)),
    h("td.secondaire", {}, CADENCES[p.cadence]),
    h("td.secondaire", {}, date(p.fin)),
    h("td.num.secondaire", {}, p.analysee ? nombre(p.comptes.gaffe) : "–"),
    h("td.num", {}, p.analysee ? pourcent(p.precision) : h("span.note", {}, "en attente")));
}

export function listeParties(donnees, page) {
  const corps = h("tbody"), compte = h("p.note", { role: "status" });
  let visibles = PAS;
  const plus = h("button.bouton", { type: "button", onclick: () => { visibles += PAS; remplir(); } }, "Afficher plus de parties");
  const remplir = () => {
    const liste = selection(donnees.parties);
    compte.textContent = liste.length ? pluriel(liste.length, "partie") : "Aucune partie ne correspond à ces filtres.";
    corps.replaceChildren(...liste.slice(0, visibles).map(ligne));
    plus.hidden = liste.length <= visibles;
  };
  const changer = (cle) => (e) => { filtres[cle] = e.target.value; visibles = PAS; remplir(); };
  const menu = (cle, nom, choix) => h("label", {}, nom, h("select", { onchange: changer(cle) },
    choix.map(([valeur, texte]) => h("option", { value: valeur, selected: filtres[cle] === valeur }, texte))));
  const jour = (cle, nom) => h("label", {}, nom, h("input", { type: "date", value: filtres[cle], onchange: changer(cle) }));

  const etat = h("span.note", { role: "status" }), avis = h("div");
  const bouton = h("button.bouton", { type: "button", onclick: async () => {
    bouton.disabled = true;
    etat.textContent = "Recherche de nouvelles parties sur Chess.com…";
    try {
      const n = await actualiser(donnees);
      etat.textContent = n
        ? `${pluriel(n, "nouvelle")} ${n > 1 ? "parties ajoutées" : "partie ajoutée"}.`
        : "Aucune nouvelle partie.";
      redessiner();
      analyse.rafraichir();
    } catch (erreur) {
      etat.textContent = erreur instanceof TypeError ? "Chess.com est injoignable. Vérifie ta connexion." : `${erreur.message}.`;
    } finally {
      bouton.disabled = false;
    }
  } }, "Actualiser");
  const redessiner = () => {
    avis.replaceChildren(avancement(donnees));
    remplir();
  };
  const analyse = boutonAnalyser(donnees, redessiner);

  page.replaceChildren(h("h1", {}, "Parties"), h("div.actualiser", {}, bouton, analyse.bouton, analyse.oubli, etat, analyse.etat), avis,
    h("div.filtres", {},
      menu("cadence", "Cadence", Object.entries(CADENCES).map(([c, nom]) => [c === "toutes" ? "" : c, nom])),
      menu("couleur", "Couleur", [["", "Toutes"], ["blancs", "Blancs"], ["noirs", "Noirs"]]),
      menu("resultat", "Résultat", [["", "Tous"], ...Object.entries(RESULTATS)]),
      jour("depuis", "Du"), jour("jusqua", "Au"),
      menu("tri", "Trier par", Object.entries(TRIS).map(([c, [nom]]) => [c, nom]))),
    compte,
    h("div.bloc.tableau", {}, h("table.liste", {}, h("thead", {}, h("tr", {},
      h("th", {}, "Résultat"), h("th", {}, "Adversaire"), h("th.secondaire", {}, "Cadence"), h("th.secondaire", {}, "Date"),
      h("th.num.secondaire", {}, "Gaffes"), h("th.num", {}, "Précision"))), corps)),
    plus);
  redessiner();
}
