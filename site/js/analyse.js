// Bouton « Analyser » : lance le workflow GitHub Actions et suit son avancement.
//
// GitHub demande une clé d'accès. Elle n'est jamais dans le site ni dans le dépôt : le
// propriétaire la crée, la saisit une fois, et elle reste dans son navigateur (localStorage).
// Elle n'est envoyée qu'à api.github.com.
import { charger } from "./nouvelles.js";
import { h, pluriel } from "./outils.js";

const STOCKAGE = "cle-github";
const PAUSE = 10_000; // délai entre deux vérifications de l'avancement
const LIMITE = 6 * 3600_000; // durée maximale d'un job GitHub Actions

// L'analyse continue quand on change de page : son état vit ici, pas dans le bouton.
let enCours = false, message = "", prevenir = () => {};
const dire = (texte) => { message = texte; prevenir(); };
const pause = (ms) => new Promise((fini) => setTimeout(fini, ms));

const lireCle = () => { try { return localStorage.getItem(STOCKAGE); } catch { return null; } };
const oublierCle = () => { try { localStorage.removeItem(STOCKAGE); } catch { /* rien à oublier */ } };

class CleRefusee extends Error {}

async function github(depot, cle, chemin, options = {}) {
  const reponse = await fetch(`https://api.github.com/repos/${depot}/actions/${chemin}`, {
    ...options, cache: "no-store",
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${cle}` },
  });
  if (reponse.status === 401) throw new CleRefusee("Clé refusée : elle est fausse ou expirée");
  if (reponse.status === 403 || reponse.status === 404) {
    throw new CleRefusee("Cette clé n'a pas le droit « Actions : Read and write » sur le dépôt");
  }
  if (!reponse.ok) throw new Error(`GitHub a répondu avec l'erreur ${reponse.status}`);
  return reponse.status === 204 ? null : reponse.json().catch(() => null);
}

/** Lance le workflow, attend la fin, puis recharge les données du site. */
async function analyser(donnees, cle) {
  const workflow = "workflows/analyse.yml";
  const derniere = async () =>
    (await github(donnees.depot, cle, `${workflow}/runs?event=workflow_dispatch&per_page=1`)).workflow_runs[0];

  dire("Lancement de l'analyse…");
  let execution = await derniere();
  // Une analyse déjà lancée (page rechargée, autre onglet) est suivie au lieu d'être doublée.
  if (!execution || execution.status === "completed") {
    const ancienne = execution?.id;
    await github(donnees.depot, cle, `${workflow}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }) });
    execution = null;
    for (let essai = 0; !execution && essai < 12; essai++) {
      await pause(PAUSE / 4);
      const vue = await derniere();
      if (vue && vue.id !== ancienne) execution = vue;
    }
    if (!execution) throw new Error("L'analyse est demandée, mais GitHub ne l'affiche pas encore. Recharge la page dans quelques minutes");
  }

  const debut = Date.now();
  while (execution.status !== "completed") {
    const minutes = Math.floor((Date.now() - new Date(execution.created_at)) / 60_000);
    dire(`Analyse en cours sur GitHub${minutes > 0 ? ` depuis ${minutes} min` : ""}… Tu peux changer de page.`);
    if (Date.now() - debut > LIMITE) throw new Error("L'analyse dure trop longtemps, regarde l'onglet Actions sur GitHub");
    await pause(PAUSE);
    try {
      execution = await github(donnees.depot, cle, `runs/${execution.id}`);
    } catch (erreur) {
      if (!(erreur instanceof TypeError)) throw erreur; // coupure réseau passagère : on réessaie
    }
  }
  if (execution.conclusion !== "success") throw new Error("L'analyse a échoué, regarde l'onglet Actions sur GitHub");
  await charger(donnees, execution.id);
  dire("Analyse terminée, le site est à jour.");
}

/** Fenêtre de saisie de la clé, avec la marche à suivre. Renvoie la clé, ou null si on annule. */
function demanderCle(depot, avertissement) {
  const adresse = "https://github.com/settings/personal-access-tokens/new?" + new URLSearchParams({
    name: "chess-bilan analyse", description: "Bouton Analyser du site chess-bilan", expires_in: "90", actions: "write",
  });
  const nom = depot.split("/")[1];
  const champ = h("input", { type: "password", required: true, autocomplete: "off", spellcheck: "false", "aria-label": "Clé GitHub", placeholder: "github_pat_…" });
  const fenetre = h("dialog", { "aria-labelledby": "titre-cle" }, h("form", { method: "dialog" },
    h("h2", { id: "titre-cle" }, "Connecter le bouton à GitHub"),
    avertissement && h("p.avis", {}, `${avertissement}.`),
    h("p", {}, `Réservé au propriétaire du dépôt ${depot}, à faire une seule fois par navigateur.`),
    h("ol", {},
      h("li", {}, h("a", { href: adresse, target: "_blank", rel: "noopener" }, "Crée une clé sur GitHub"), "."),
      h("li", {}, "Dans « Repository access », choisis « Only select repositories », puis ", h("b", {}, nom), "."),
      h("li", {}, "Dans les permissions, vérifie que ", h("b", {}, "Actions"), " est sur « Read and write », et rien d'autre."),
      h("li", {}, "Génère la clé et colle-la ici :")),
    champ,
    h("p.note", {}, "La clé reste dans ce navigateur. Ne la saisis pas sur un ordinateur partagé."),
    h("div.actualiser", {}, h("button.bouton", { value: "ok" }, "Enregistrer et analyser"),
      h("button.bouton", { value: "", formnovalidate: true }, "Annuler"))));
  document.body.append(fenetre);
  return new Promise((fini) => {
    fenetre.addEventListener("close", () => {
      const cle = champ.value.trim();
      fenetre.remove();
      fini(fenetre.returnValue === "ok" && cle ? cle : null);
    });
    fenetre.showModal();
  });
}

async function lancer(donnees) {
  let cle = lireCle(), avertissement = "";
  enCours = true;
  try {
    for (;;) {
      if (!cle) {
        dire("");
        cle = await demanderCle(donnees.depot, avertissement);
        if (!cle) return;
        try { localStorage.setItem(STOCKAGE, cle); } catch { /* la clé vaut pour cette fois */ }
      }
      try {
        return await analyser(donnees, cle);
      } catch (erreur) {
        if (!(erreur instanceof CleRefusee)) throw erreur;
        oublierCle();
        cle = null;
        avertissement = erreur.message;
      }
    }
  } catch (erreur) {
    dire(erreur instanceof TypeError ? "GitHub est injoignable. Vérifie ta connexion." : `${erreur.message}.`);
  } finally {
    enCours = false;
    prevenir();
  }
}

/**
 * Bouton « Analyser », son message et le lien pour oublier la clé.
 * `apres` est appelé quand l'état change ; `rafraichir` met le bouton à jour depuis la page.
 */
export function boutonAnalyser(donnees, apres) {
  const etat = h("span.note", { role: "status" });
  const bouton = h("button.bouton", { type: "button", onclick: () => lancer(donnees) });
  const oubli = h("button.bouton.discret", { type: "button", onclick: () => { oublierCle(); rafraichir(); } }, "Oublier la clé GitHub");
  function rafraichir() {
    const attente = donnees.parties.filter((p) => !p.analysee).length;
    bouton.textContent = enCours ? "Analyse en cours" : attente ? `Analyser ${pluriel(attente, "partie")}` : "Tout est analysé";
    bouton.disabled = enCours || !attente;
    oubli.hidden = enCours || !lireCle();
    etat.textContent = message;
  }
  prevenir = () => { rafraichir(); apres(); };
  rafraichir();
  return { bouton, etat, oubli, rafraichir };
}
