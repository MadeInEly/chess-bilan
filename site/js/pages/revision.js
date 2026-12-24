// Révision de toutes mes gaffes, par séries. Une position réussie revient de moins en moins souvent ;
// une position ratée revient dans la même série, puis le lendemain.
import { cleGaffe, rejouer } from "../exercice.js";
import { CADENCES, PHASES, date, francais, h, nombre, pluriel } from "../outils.js";

const STOCKAGE = "revision-gaffes"; // { "partie/demi-coup": [réussites de suite, jour du prochain rappel] }
const DELAIS = [1, 3, 7, 21, 60]; // jours avant le rappel, selon le nombre de réussites de suite
const SOLIDE = 3; // réussites de suite pour considérer qu'une position est sue
const TAILLE = 10; // positions par série
const ECART = 3; // une position ratée revient après ce nombre de positions

/** Numéro du jour, à l'heure locale. */
const aujourdhui = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);

let memoire = {}; // copie de cette visite : sert si le stockage est bloqué, ou illisible un instant
function lire() {
  try { memoire = { ...memoire, ...JSON.parse(localStorage.getItem(STOCKAGE)) }; } catch { /* stockage bloqué */ }
  return memoire;
}
function noter(gaffe, reussie) {
  const suivi = lire(), cle = cleGaffe(gaffe);
  const serie = reussie ? Math.min((suivi[cle]?.[0] ?? 0) + 1, DELAIS.length - 1) : 0;
  suivi[cle] = [serie, aujourdhui() + DELAIS[serie]];
  try { localStorage.setItem(STOCKAGE, JSON.stringify(suivi)); } catch { /* stockage bloqué : vaut pour cette visite */ }
}

/** Range les gaffes : à revoir aujourd'hui (les plus en retard d'abord), jamais vues, sues. */
function trier(gaffes) {
  const suivi = lire(), jour = aujourdhui(), etat = (g) => suivi[cleGaffe(g)];
  return {
    aRevoir: gaffes.filter((g) => etat(g)?.[1] <= jour).sort((a, b) => etat(a)[1] - etat(b)[1]),
    nouvelles: gaffes.filter((g) => !etat(g)),
    sues: gaffes.filter((g) => etat(g)?.[0] >= SOLIDE).length,
  };
}

/** Prochaine série : ce qui est à revoir, puis des nouvelles, une seule par partie pour varier. */
function composer({ aRevoir, nouvelles }) {
  const serie = aRevoir.slice(0, TAILLE), parties = new Set();
  for (const g of nouvelles) {
    if (serie.length === TAILLE) break;
    if (parties.has(g.partie)) continue;
    parties.add(g.partie);
    serie.push(g);
  }
  return serie;
}

let chargement = null;
function charger() {
  chargement ??= fetch("data/gaffes.json").then((reponse) => {
    if (!reponse.ok) throw new Error("La liste des gaffes n'a pas pu être chargée.");
    return reponse.json();
  }).catch((erreur) => { chargement = null; throw erreur; });
  return chargement;
}

let phase = "toutes"; // gardé d'une visite de la page à l'autre

export async function revision(donnees, page, parametres, signal) {
  const toutes = await charger();
  if (signal.aborted) return;
  const contenu = h("div"), bilan = h("p"), choix = h("div.choix", { role: "group", "aria-label": "Phase de jeu" });
  let fermeture = new AbortController(); // arrête la série en cours quand on en change
  signal.addEventListener("abort", () => fermeture.abort());
  page.replaceChildren(h("h1", {}, "Réviser mes gaffes"),
    h("p.note", {}, "Retrouve le bon coup. Ce que tu rates revient vite, ce que tu réussis revient de plus en plus tard."),
    choix, bilan, contenu);

  const choisies = () => toutes.filter((g) => phase === "toutes" || g.phase === phase);
  function compter() {
    const { aRevoir, nouvelles, sues } = trier(choisies());
    bilan.replaceChildren(h("b", {}, nombre(aRevoir.length)), " à revoir aujourd'hui · ", h("b", {}, nombre(nouvelles.length)), ` jamais ${nouvelles.length > 1 ? "vues" : "vue"} · `,
      h("b", {}, nombre(sues)), ` ${sues > 1 ? "sues" : "sue"} (${SOLIDE} réussites de suite)`);
  }

  function nouvelleSerie() {
    fermeture.abort();
    fermeture = new AbortController();
    choix.replaceChildren(...Object.entries({ toutes: "Toutes", ...PHASES }).map(([cle, nom]) =>
      h("button.bouton", { type: "button", "aria-pressed": String(cle === phase), onclick: () => { phase = cle; nouvelleSerie(); } }, nom)));
    compter();
    const gaffes = composer(trier(choisies()));
    if (!gaffes.length) {
      contenu.replaceChildren(h("p", {}, toutes.length ? "Rien à réviser aujourd'hui ici : reviens demain, ou choisis une autre phase." : "Aucune gaffe trouvée dans les parties analysées."));
      return;
    }
    jouerSerie(gaffes, fermeture.signal);
  }

  function jouerSerie(gaffes, arret) {
    const file = gaffes.map((gaffe) => ({ gaffe, rappel: false }));
    const resultats = new Map(); // gaffe -> réussie du premier coup
    let actuelle, ratee;
    const pas = h("div.pas", { "aria-hidden": "true" }), avancee = h("h2"), contexte = h("div");
    const exercice = rejouer({ donnees, signal: arret, rate: () => { ratee = true; }, fini: terminer });
    const solution = h("button.bouton", { type: "button", onclick: exercice.solution }, "Voir la solution");
    const suivante = h("button.bouton.principal", { type: "button", onclick: avancer });
    contenu.replaceChildren(h("div.partie", {},
      h("div", {}, exercice.echiquier, h("div.navigation", { style: "padding-left:0" }, solution, suivante)),
      h("div", {}, exercice.message, h("div.bloc", {}, avancee, pas, contexte))));
    avancer();

    function dessiner() {
      pas.replaceChildren(...gaffes.map((g) => h("i", { class: resultats.has(g) ? (resultats.get(g) ? "reussi" : "rate") : g === actuelle.gaffe && "ici" })));
    }

    function avancer() {
      if (!file.length) return conclure();
      actuelle = file.shift();
      ratee = false;
      const { gaffe, rappel } = actuelle, partie = donnees.parties.find((p) => p.id === gaffe.partie);
      solution.hidden = false;
      suivante.hidden = true;
      avancee.textContent = rappel ? "Deuxième chance" : `Position ${gaffes.indexOf(gaffe) + 1} sur ${gaffes.length}`;
      contexte.replaceChildren(h("p", {}, partie ? `Contre ${partie.adversaire}, ${CADENCES[partie.cadence].toLowerCase()}, ${date(partie.fin)}. ` : "",
        `${PHASES[gaffe.phase]}, coup ${Math.ceil(gaffe.demi_coup / 2)}.`));
      dessiner();
      exercice.poser(gaffe);
    }

    /** La réponse est affichée : on note le résultat. Une deuxième chance ne change pas la note. */
    function terminer(gaffe) {
      if (!actuelle.rappel) {
        resultats.set(gaffe, !ratee);
        noter(gaffe, !ratee);
        if (ratee) file.splice(ECART, 0, { gaffe, rappel: true });
        compter();
        dessiner();
      }
      contexte.append(h("p", {}, h("a", { href: `#/partie/${gaffe.partie}/${gaffe.demi_coup}` }, "Revoir toute la partie")));
      solution.hidden = true;
      suivante.textContent = file.length ? "Suivante" : "Terminer";
      suivante.hidden = false;
      suivante.focus({ preventScroll: true });
    }

    function conclure() {
      const ratees = gaffes.filter((g) => !resultats.get(g)), bonnes = gaffes.length - ratees.length;
      const encore = h("button.bouton.principal", { type: "button", onclick: nouvelleSerie }, "Nouvelle série");
      contenu.replaceChildren(h("section.bloc", {},
        h("h2", {}, `${bonnes} sur ${gaffes.length} du premier coup`),
        ratees.length ? [h("p", {}, `${pluriel(ratees.length, "position")} à revoir demain :`),
          h("ul", {}, ratees.map((g) => h("li", {}, h("a", { href: `#/partie/${g.partie}/${g.demi_coup}` },
            `${francais(g.meilleur)} au lieu de ${francais(g.joue)}`), `, ${PHASES[g.phase].toLowerCase()}`)))] : h("p", {}, "Sans faute, bravo ! Ces positions reviendront dans quelques jours."),
        encore));
      encore.focus({ preventScroll: true });
    }
  }

  nouvelleSerie();
}
