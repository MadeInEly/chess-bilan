// Petites fonctions partagées : création d'éléments, formats français, notation des coups.

/** Crée un élément. Les textes passent par append(), jamais par innerHTML. */
export function h(balise, attributs = {}, ...enfants) {
  const [nom, ...classes] = balise.split(".");
  const element = document.createElement(nom);
  if (classes.length) element.className = classes.join(" ");
  appliquer(element, attributs);
  element.append(...enfants.flat().filter((e) => e !== null && e !== undefined && e !== false));
  return element;
}

/** Même chose pour le SVG. */
export function s(nom, attributs = {}, ...enfants) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", nom);
  appliquer(element, attributs);
  element.append(...enfants.flat());
  return element;
}

function appliquer(element, attributs) {
  for (const [cle, valeur] of Object.entries(attributs)) {
    if (valeur === null || valeur === undefined || valeur === false) continue;
    if (cle.startsWith("on")) element.addEventListener(cle.slice(2), valeur);
    else element.setAttribute(cle, valeur === true ? "" : valeur);
  }
}

export const CADENCES = { toutes: "Toutes", bullet: "Bullet", blitz: "Blitz", rapid: "Rapide", daily: "Daily" };
export const RESULTATS = { victoire: "Victoire", nulle: "Nulle", defaite: "Défaite" };
export const PHASES = { ouverture: "Ouverture", milieu: "Milieu de partie", finale: "Finale" };
export const CLASSES = {
  meilleur: { nom: "Meilleur coup", pluriel: "Meilleurs coups", symbole: "★", couleur: "#0a8f1e" },
  excellent: { nom: "Excellent", pluriel: "Excellents", symbole: "!", couleur: "#00806f" },
  bon: { nom: "Bon", pluriel: "Bons", symbole: "✓", couleur: "#6f6f6f" },
  imprecision: { nom: "Imprécision", pluriel: "Imprécisions", symbole: "?!", couleur: "#b57c00" },
  erreur: { nom: "Erreur", pluriel: "Erreurs", symbole: "?", couleur: "#d2602b" },
  gaffe: { nom: "Gaffe", pluriel: "Gaffes", symbole: "??", couleur: "#dc3c3d" },
};
export const FAUTES = ["imprecision", "erreur", "gaffe"];

export function symbole(classe) {
  const c = CLASSES[classe];
  return h(`span.sym.s-${classe}`, { title: c.nom, role: "img", "aria-label": c.nom }, c.symbole);
}

export function nombre(valeur, decimales = 0) {
  if (valeur === null || valeur === undefined) return "–";
  return valeur.toLocaleString("fr-FR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}
export const pourcent = (valeur, decimales = 1) =>
  valeur === null || valeur === undefined ? "–" : `${nombre(valeur, decimales)} %`;
export const pluriel = (n, mot) => `${nombre(n)} ${mot}${n > 1 ? "s" : ""}`;

/** Horodatage Unix (secondes) -> « 12 déc. 2026 ». */
export const date = (secondes) =>
  new Date(secondes * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/** Notation SAN anglaise -> française : Nf3 -> Cf3, e8=Q -> e8=D. */
const PIECES = { K: "R", Q: "D", R: "T", B: "F", N: "C" };
export const francais = (san) => san.replace(/[KQRBN]/g, (lettre) => PIECES[lettre]);

/** Suite de coups numérotée à partir du demi-coup `debut` (1 = premier coup des Blancs). */
export function suite(coups, debut) {
  return coups.map((san, i) => {
    const n = debut + i;
    const numero = Math.ceil(n / 2);
    const prefixe = n % 2 ? `${numero}. ` : i === 0 ? `${numero}… ` : "";
    return prefixe + francais(san);
  }).join(" ");
}

/** Évaluation du point de vue des Blancs : « +1,3 », « +mat en 4 »... */
export function evaluation(e) {
  if ("mat" in e) return `${e.mat > 0 ? "+" : "−"}mat en ${Math.abs(e.mat)}`;
  const pions = e.cp / 100;
  const signe = pions > 0 ? "+" : pions < 0 ? "−" : "";
  return signe + nombre(Math.abs(pions), 1);
}

export function pendule(secondes) {
  if (secondes === undefined) return "";
  const t = Math.floor(secondes);
  const deux = (n) => String(n).padStart(2, "0");
  const heures = Math.floor(t / 3600);
  return heures ? `${heures}:${deux(Math.floor(t / 60) % 60)}:${deux(t % 60)}` : `${Math.floor(t / 60)}:${deux(t % 60)}`;
}

/** Rangée de boutons pour choisir une cadence. Seules les cadences jouées sont proposées. */
export function choixCadence(donnees, actuelle, changer) {
  return h("div.choix", { role: "group", "aria-label": "Cadence" },
    Object.entries(CADENCES).filter(([c]) => donnees.bilan[c].parties).map(([c, nom]) =>
      h("button.bouton", { type: "button", "aria-pressed": String(c === actuelle), onclick: () => changer(c) }, nom)));
}

/** Rappel de l'avancement tant que toutes les parties ne sont pas analysées. */
export function avancement(donnees) {
  const faites = donnees.parties.filter((p) => p.analysee).length;
  const total = donnees.parties.length;
  if (faites === total) return "";
  return h("p.avis", {}, `${nombre(faites)} parties analysées sur ${nombre(total)}. `,
    "Les précisions et les fautes portent sur les parties analysées, les plus récentes d'abord.");
}
