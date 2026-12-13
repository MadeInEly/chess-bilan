// Point d'entrée : charge les données, choisit la page selon l'adresse (#/...), gère le thème.
import { restaurer } from "./nouvelles.js";
import { h } from "./outils.js";
import { ouvertures, phasesDeJeu, tableauDeBord } from "./pages/bilan.js";
import { exercices } from "./pages/exercices.js";
import { visualiseur } from "./pages/partie.js";
import { listeParties } from "./pages/parties.js";

const PAGES = { "": tableauDeBord, ouvertures, phases: phasesDeJeu, parties: listeParties, partie: visualiseur, exercices };
const page = document.getElementById("page");
let donnees, precedente;
let controle = new AbortController(); // annulé à chaque changement de page (écouteurs, requêtes)

async function afficher() {
  const [nom, ...parametres] = location.hash.replace(/^#\/?/, "").split("/");
  const rendu = Object.hasOwn(PAGES, nom) ? PAGES[nom] : tableauDeBord;
  controle.abort();
  controle = new AbortController();
  const { signal } = controle;
  const actif = nom === "partie" ? "parties" : nom;
  for (const lien of document.querySelectorAll("#menu a")) {
    if (lien.getAttribute("href") === `#/${actif}`) lien.setAttribute("aria-current", "page");
    else lien.removeAttribute("aria-current");
  }
  try {
    await rendu(donnees, page, parametres, signal);
  } catch (erreur) {
    if (signal.aborted) return;
    console.error(erreur);
    page.replaceChildren(h("h1", {}, "Impossible d'afficher cette page"), h("p", {}, erreur.message), h("a", { href: "#/parties" }, "Retour aux parties"));
  }
  if (signal.aborted) return;
  // D'un exercice à l'autre on garde la position de défilement ; sinon on remonte.
  if (precedente !== undefined && precedente !== nom) {
    scrollTo(0, 0);
    page.focus({ preventScroll: true });
  }
  precedente = nom;
}

function installerTheme() {
  const bouton = document.getElementById("theme"), racine = document.documentElement;
  const systeme = matchMedia("(prefers-color-scheme: dark)");
  const sombre = () => (racine.dataset.theme ? racine.dataset.theme === "dark" : systeme.matches);
  const nommer = () => { bouton.textContent = sombre() ? "Mode clair" : "Mode sombre"; };
  bouton.addEventListener("click", () => {
    racine.dataset.theme = sombre() ? "light" : "dark";
    try { localStorage.setItem("theme", racine.dataset.theme); } catch { /* le choix vaut pour cette visite */ }
    nommer();
  });
  systeme.addEventListener("change", nommer);
  nommer();
}

async function demarrer() {
  installerTheme();
  try {
    const reponse = await fetch("data/summary.json", { cache: "no-cache" });
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
    donnees = await reponse.json();
    donnees.publiees = new Set(donnees.parties.map((p) => p.id)); // parties présentes dans le site
    restaurer(donnees);
  } catch (erreur) {
    page.replaceChildren(h("h1", {}, "Données indisponibles"), h("p", {}, `Le fichier des analyses n'a pas pu être chargé (${erreur.message}). Recharge la page dans un instant.`));
    return;
  }
  document.getElementById("pseudo").textContent = donnees.pseudo;
  document.getElementById("fraicheur").textContent =
    `Mis à jour le ${new Date(donnees.genere_le).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}` +
    (donnees.moteurs.length ? `, ${donnees.moteurs.join(", ")}, profondeur ${donnees.profondeurs.join(" et ")}.` : ".");
  addEventListener("hashchange", afficher);
  await afficher();
}

demarrer();
