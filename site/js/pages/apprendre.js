// Apprendre les ouvertures : une liste par couleur, puis chaque ligne à découvrir et à rejouer de mémoire.
// Les leçons sont écrites dans lecons/ouvertures.json ; data/repertoire.json les compare à mes parties.
import { Chessground } from "../../vendor/chessground/chessground.min.js";
import { Chess } from "../../vendor/chess.js/chess.js";
import { coupsLegaux } from "../essai.js";
import { francais, h, nombre, pluriel, suite } from "../outils.js";
import { lienAnalyse } from "./analyse.js";
import { cases, trait } from "./partie.js";

const COULEURS = { blancs: "Avec les Blancs", noirs: "Avec les Noirs" };
const STOCKAGE = "lignes-apprises"; // clés « leçon/ligne » des lignes jouées sans faute

function lireApprises() {
  try { return new Set(JSON.parse(localStorage.getItem(STOCKAGE)) ?? []); } catch { return new Set(); }
}
function retenir(cle) {
  try { localStorage.setItem(STOCKAGE, JSON.stringify([...lireApprises().add(cle)])); } catch { /* stockage bloqué : tant pis */ }
}

let chargement = null;
function charger() {
  const lire = async (adresse) => {
    const reponse = await fetch(adresse);
    if (!reponse.ok) throw new Error("Les leçons n'ont pas pu être chargées.");
    return reponse.json();
  };
  chargement ??= Promise.all([
    lire("lecons/ouvertures.json"),
    lire("data/repertoire.json").catch(() => ({ lecons: {}, coups: {} })), // les leçons marchent sans
  ]).catch((erreur) => { chargement = null; throw erreur; });
  return chargement;
}

export async function apprendre(donnees, page, [nom = "blancs", numero, mode], signal) {
  const [lecons, repertoire] = await charger();
  if (signal.aborted) return;
  const lecon = lecons.find((l) => l.id === nom);
  if (!lecon) return listeLecons(page, lecons, repertoire, Object.hasOwn(COULEURS, nom) ? nom : "blancs");
  const n = Math.max(0, Math.min(lecon.lignes.length - 1, (Number(numero) || 1) - 1));
  afficherLigne({ page, lecon, n, repertoire, entrainement: mode === "entrainement", signal });
}

/** Mes résultats dans cette ouverture : { total, score sur 100 }, ou null si je ne l'ai jamais eue. */
function mesResultats(repertoire, lecon) {
  const r = repertoire.lecons[lecon.id];
  if (!r) return null;
  const total = r.victoires + r.nulles + r.defaites;
  return { total, score: (100 * (r.victoires + r.nulles / 2)) / total };
}
const texteResultats = (r) => (r ? `${pluriel(r.total, "partie")}, ${nombre(r.score)} % des points` : "Jamais eue dans tes parties");

function listeLecons(page, lecons, repertoire, couleur) {
  const apprises = lireApprises();
  const liste = lecons.filter((l) => l.couleur === couleur);
  // Priorité à celle où je marque le moins de points, avec assez de parties pour que ça veuille dire quelque chose.
  const faible = liste.map((lecon) => ({ lecon, r: mesResultats(repertoire, lecon) }))
    .filter(({ r }) => r?.total >= 8 && r.score < 50).sort((a, b) => a.r.score - b.r.score)[0];
  page.replaceChildren(
    h("h1", {}, "Apprendre les ouvertures"),
    h("p.note", {}, "Découvre chaque ligne coup par coup, puis rejoue-la de mémoire."),
    h("div.choix", { role: "group", "aria-label": "Couleur" }, Object.entries(COULEURS).map(([c, titre]) =>
      h("a.bouton", { href: `#/apprendre/${c}`, "aria-current": c === couleur && "true" }, titre))),
    ...(faible ? [h("p.avis", {}, "À travailler en premier : ", h("a", { href: `#/apprendre/${faible.lecon.id}/1` }, faible.lecon.nom),
      ` (${texteResultats(faible.r)}).`)] : []),
    h("div.lecons", {}, liste.map((lecon) => {
      const faites = lecon.lignes.filter((_, i) => apprises.has(`${lecon.id}/${i}`)).length;
      return h("section.bloc", {},
        h("h2", {}, h("a", { href: `#/apprendre/${lecon.id}/1` }, lecon.nom)),
        h("p.note", {}, suite(lecon.depart.split(" "), 1)),
        h("p", {}, lecon.resume),
        h("p.note", {}, `${texteResultats(mesResultats(repertoire, lecon))}. `,
          h("span", { class: faites === lecon.lignes.length && "acquis" },
            `${faites} ${faites > 1 ? "lignes sues" : "ligne sue"} sur ${lecon.lignes.length}.`)));
    })));
}

function afficherLigne({ page, lecon, n, repertoire, entrainement, signal }) {
  const ligne = lecon.lignes[n], adresse = `#/apprendre/${lecon.id}`;
  const camp = lecon.couleur === "blancs" ? "white" : "black";
  const amorce = lecon.depart.split(" ").length; // les coups qui définissent l'ouverture
  const jeu = new Chess();
  const positions = [{ fen: jeu.fen() }, ...ligne.coups.map(([san, texte]) => {
    const coup = jeu.move(san);
    return { fen: jeu.fen(), san, uci: coup.lan, texte };
  })];
  const dernier = positions.length - 1;
  const aMoi = (i) => trait(positions[i].fen) === camp; // vrai si c'est à moi de jouer dans la position i
  let i = 0, fautes = 0, essais = 0; // essais ratés sur le coup en cours
  let minuterie;
  signal.addEventListener("abort", () => clearTimeout(minuterie));

  const echiquier = h("div.echiquier"), panneau = h("div.bloc.explication", { "aria-live": "polite" });
  const liste = h("div.coups"), navigation = h("div.navigation", { style: "padding-left:0" });
  const apprises = lireApprises();
  const lien = (texte, k, mode) => h("a.bouton", { href: `${adresse}/${k + 1}${mode ? "/entrainement" : ""}` }, texte);

  page.replaceChildren(
    h("h1", {}, lecon.nom),
    h("p.note", {}, h("a", { href: `#/apprendre/${lecon.couleur}` }, COULEURS[lecon.couleur]), ` · ${texteResultats(mesResultats(repertoire, lecon))}`),
    h("div.choix", { role: "group", "aria-label": "Mode" }, [[false, "Découvrir"], [true, "M'entraîner"]].map(([mode, titre]) =>
      h("a.bouton", { href: `${adresse}/${n + 1}${mode ? "/entrainement" : ""}`, "aria-current": mode === entrainement && "true" }, titre))),
    h("div.partie", {},
      h("div", {}, echiquier, navigation),
      h("div", {}, panneau,
        h("div.bloc", {}, h("h2", {}, ligne.nom), liste),
        lecon.lignes.length > 1 && h("div.bloc", {}, h("h2", {}, "Lignes de cette ouverture"),
          h("ul.lignes", {}, lecon.lignes.map((l, k) => h("li", {},
            h("a", { href: `${adresse}/${k + 1}${entrainement ? "/entrainement" : ""}`, "aria-current": k === n && "true" }, l.nom),
            apprises.has(`${lecon.id}/${k}`) && h("span.acquis", {}, "sue"))))))));

  const plateau = Chessground(echiquier, { orientation: camp, animation: { duration: 180 }, premovable: { enabled: false },
    movable: { free: false, events: { after: essayer } } });

  function montrer(fleches = []) {
    const p = positions[i], jouable = entrainement && i < dernier && aMoi(i);
    plateau.set({ fen: p.fen, turnColor: trait(p.fen), lastMove: cases(p.uci), check: /[+#]$/.test(p.san ?? ""),
      movable: { color: jouable ? camp : undefined, dests: jouable ? coupsLegaux(p.fen) : new Map() },
      drawable: { enabled: false, visible: true, autoShapes: fleches } });
    // À l'entraînement, on ne montre que les coups déjà joués.
    const visibles = entrainement ? i : dernier;
    liste.replaceChildren(...positions.slice(1, visibles + 1).flatMap((q, k) => {
      const bouton = h("button", { type: "button", disabled: entrainement, "aria-current": k + 1 === i && "true", onclick: () => aller(k + 1) }, francais(q.san));
      return k % 2 ? [bouton] : [h("span", {}, `${k / 2 + 1}.`), bouton];
    }));
    const actif = liste.querySelector("[aria-current]");
    liste.scrollTop = actif ? actif.offsetTop - liste.clientHeight / 2 : 0;
  }
  const dire = (titre, ...contenu) => panneau.replaceChildren(h("p.titre-coup", {}, titre), ...contenu.filter(Boolean));

  /** Ce que je joue d'habitude à la place du coup k, si c'est autre chose. */
  function habitude(k) {
    const joues = repertoire.coups[`${lecon.id}/${n}/${k - 1}`];
    if (k <= amorce || !joues || joues[0][0] === positions[k].san || joues[0][1] < 2) return null;
    return h("p.note", {}, `Dans tes parties, ici, tu joues surtout ${francais(joues[0][0])} (${joues[0][1]} fois).`);
  }

  // --- Découvrir : avancer et reculer dans la ligne, avec les explications ---
  const fleche = (texte, titre, cible) => h("button.bouton.fleche", { type: "button", title: titre, "aria-label": titre, onclick: () => aller(cible()) }, texte);
  const debut = fleche("«", "Début", () => 0), precedent = fleche("‹", "Coup précédent", () => i - 1);
  const suivant = fleche("›", "Coup suivant", () => i + 1), fin = fleche("»", "Fin", () => dernier);

  function aller(cible) {
    i = Math.max(0, Math.min(dernier, cible));
    montrer();
    debut.disabled = precedent.disabled = i === 0;
    suivant.disabled = fin.disabled = i === dernier;
    const p = positions[i];
    if (!i) return dire(ligne.nom, h("p", {}, lecon.resume), h("p.note", {}, "Avance avec › ou la flèche droite du clavier."));
    dire(suite([p.san], i), p.texte && h("p", {}, p.texte), !aMoi(i) && habitude(i),
      i === dernier && h("p", {}, h("b", {}, "La suite : "), ligne.fin),
      i === dernier && h("div.actualiser", {}, h("a.bouton.principal", { href: `${adresse}/${n + 1}/entrainement` }, "M'entraîner"), continuer()));
  }

  // --- M'entraîner : je joue mes coups, l'adversaire répond tout seul ---
  const continuer = () => h("a.bouton", { href: lienAnalyse(positions[dernier].fen, lecon.couleur) }, "Continuer dans l'analyse");

  function tour() {
    essais = 0;
    montrer();
    if (i === dernier) return terminer();
    if (aMoi(i)) return demander();
    dire(i ? `Oui, ${suite([positions[i].san], i)}` : ligne.nom, h("p", {}, i ? positions[i].texte : "Les Blancs commencent."));
    minuterie = setTimeout(() => { i++; tour(); }, i ? 900 : 500);
  }

  function demander() {
    const adverse = positions[i], mien = positions[i - 1];
    dire("À toi de jouer",
      i > 0 && h("p", {}, h("b", {}, suite([adverse.san], i)), adverse.texte ? ` : ${adverse.texte}` : " a été joué."),
      mien?.texte && h("p.note", {}, `Ton coup d'avant, ${francais(mien.san)} : ${mien.texte}`),
      !i && h("p", {}, "Joue le premier coup de la ligne sur l'échiquier."));
  }

  function essayer(orig, dest) {
    if (orig + dest === positions[i + 1].uci.slice(0, 4)) {
      i++;
      return tour();
    }
    fautes++;
    essais++;
    const joue = new Chess(positions[i].fen).move({ from: orig, to: dest, promotion: "q" }).san;
    dire(`${francais(joue)} n'est pas le coup de cette ligne`, h("p", {}, essais > 1 ? "Regarde la flèche, puis joue le coup." : "Essaie encore."));
    minuterie = setTimeout(() => montrer(essais > 1 ? solution() : []), 500);
  }

  const solution = () => [{ orig: positions[i + 1].uci.slice(0, 2), dest: positions[i + 1].uci.slice(2, 4), brush: "green" }];

  function aider() {
    if (i === dernier || !aMoi(i)) return;
    clearTimeout(minuterie);
    fautes++;
    essais = 2; // la flèche reste affichée si le coup suivant est faux
    montrer(solution());
    const p = positions[i + 1];
    dire(`Le coup : ${suite([p.san], i + 1)}`, h("p", {}, p.texte), habitude(i + 1));
  }

  function terminer() {
    if (!fautes) retenir(`${lecon.id}/${n}`);
    dire(fautes ? `Ligne terminée, avec ${pluriel(fautes, "faute")}` : "Ligne terminée sans faute, bravo !",
      h("p", {}, h("b", {}, "La suite : "), ligne.fin),
      h("div.actualiser", {},
        n < lecon.lignes.length - 1 && lien("Ligne suivante", n + 1, true),
        h("button.bouton", { type: "button", onclick: recommencer }, "Recommencer"), continuer()));
  }

  function recommencer() {
    clearTimeout(minuterie);
    i = fautes = 0;
    tour();
  }

  if (entrainement) {
    navigation.append(h("button.bouton", { type: "button", onclick: aider }, "Voir le coup"),
      h("button.bouton", { type: "button", onclick: recommencer }, "Recommencer"));
    tour();
  } else {
    navigation.append(debut, precedent, suivant, fin);
    document.addEventListener("keydown", (e) => {
      const cible = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: dernier }[e.key];
      if (cible === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      aller(cible);
    }, { signal });
    aller(0);
  }
}
