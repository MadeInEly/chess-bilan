// Échiquier d'analyse libre : jouer pour les deux camps à partir de n'importe quelle position,
// avec l'avis de Stockfish. L'analyse en cours est gardée dans le navigateur.
import { Chessground } from "../../vendor/chessground/chessground.min.js";
import { Chess, DEFAULT_POSITION } from "../../vendor/chess.js/chess.js";
import { Essai, choisirPromotion, coupsLegaux } from "../essai.js";
import { evaluation, francais, h, symbole } from "../outils.js";
import { cases, trait } from "./partie.js";

const STOCKAGE = "analyse-libre"; // { fen de départ, coups joués, orientation }

/** Adresse de la page d'analyse sur une position donnée, vue du côté des « blancs » ou des « noirs ». */
export const lienAnalyse = (fen, couleur) => `#/analyse/${couleur}/${fen.replaceAll(" ", "_")}`;

/** Lit une position FEN ou une partie PGN : { fen, coups }. Lève une erreur en français si c'est impossible. */
export function lire(texte) {
  texte = texte.trim();
  let jeu;
  if (/^[1-8pnbrqk/]+\s+[wb]\b/i.test(texte)) {
    try { jeu = new Chess(texte); } catch { throw new Error("Cette position FEN n'est pas valide."); }
    verifier(jeu);
    return { fen: jeu.fen(), coups: [] };
  }
  jeu = new Chess();
  try { jeu.loadPgn(texte); } catch { throw new Error("Ce texte n'est ni une position FEN, ni une partie PGN valide."); }
  const coups = jeu.history({ verbose: true });
  if (!coups.length) throw new Error("Aucun coup trouvé dans ce texte.");
  verifier(new Chess(coups[0].before));
  return { fen: coups[0].before, coups: coups.map((c) => c.lan) };
}

/** Refuse les positions impossibles, que Stockfish ne sait pas traiter. */
function verifier(jeu) {
  const pieces = jeu.board().flat().filter(Boolean), attaquant = jeu.turn();
  const roi = pieces.find((p) => p.type === "k" && p.color !== attaquant);
  if (jeu.isAttacked(roi.square, attaquant)) throw new Error("Position impossible : le camp qui vient de jouer est en échec.");
  if (["w", "b"].some((c) => pieces.filter((p) => p.color === c).length > 16)) throw new Error("Position impossible : un camp a plus de 16 pièces.");
}

export function analyse(donnees, page, [couleur, ...position], signal) {
  let orientation = "white", essai;
  let conseil = false; // vrai : on montre le meilleur coup de la position affichée

  const echiquier = h("div.echiquier"), remplissage = h("i"), liste = h("div.coups");
  const barre = h("div.barre-eval", { "aria-hidden": "true" }, remplissage);
  const panneau = h("div.bloc.explication", { "aria-live": "polite" }), blocListe = h("div.bloc", {}, h("h2", {}, "Coups joués"), liste);
  const bouton = (texte, action) => h("button.bouton", { type: "button", onclick: action }, texte);
  const fleche = (texte, nom, cible) => h("button.bouton.fleche", { type: "button", title: nom, "aria-label": nom, onclick: () => essai.aller(cible()) }, texte);
  const debut = fleche("«", "Début", () => 0), precedent = fleche("‹", "Coup précédent", () => essai.i - 1);
  const suivant = fleche("›", "Coup suivant", () => essai.i + 1), fin = fleche("»", "Fin", () => essai.noeuds.length - 1);
  const boutonConseil = bouton("Meilleur coup", () => {
    conseil = !conseil;
    afficher();
    if (conseil && !essai.position.eval) essai.evaluer();
  });

  page.replaceChildren(
    h("h1", {}, "Analyse"),
    h("p.note", {}, "Joue les coups que tu veux, pour les deux camps : Stockfish juge chacun d'eux."),
    h("div.partie", {},
      h("div", {}, h("div.avec-barre", {}, barre, echiquier),
        h("div.navigation", {}, debut, precedent, suivant, fin, boutonConseil,
          bouton("Retourner", () => { orientation = orientation === "white" ? "black" : "white"; afficher(); }),
          bouton("Recommencer", () => ouvrir({ fen: DEFAULT_POSITION, coups: [] })),
          bouton("Charger une position", demanderPosition))),
      h("div", {}, panneau, blocListe)));

  const plateau = Chessground(echiquier, { orientation, coordinates: true, animation: { duration: 180 },
    premovable: { enabled: false }, movable: { free: false, events: { after: deplacer } } });

  function ouvrir({ fen, coups }) {
    essai?.fermer();
    const champs = fen.split(" ");
    essai = new Essai({
      libre: true, racine: { fen }, coups, demiCoup: (Number(champs[5]) - 1) * 2 + (champs[1] === "b" ? 1 : 0),
      profondeur: donnees.profondeurs.at(-1) ?? 18, seuils: donnees.seuils,
      afficher: () => { if (!signal.aborted) afficher(); },
    });
    afficher();
    if (coups.length || conseil) essai.evaluer();
  }

  function afficher() {
    const { position, noeuds, i } = essai, couleurTrait = trait(position.fen);
    let formes = essai.formes();
    if (conseil) {
      formes = formes.filter((f) => !f.dest); // une seule flèche verte à la fois
      const [orig, dest] = cases(position.meilleur_uci);
      if (orig) formes.push({ orig, dest, brush: "green" });
    }
    plateau.set({ fen: position.fen, turnColor: couleurTrait, lastMove: cases(position.uci), orientation,
      check: new Chess(position.fen).inCheck(), movable: { color: couleurTrait, dests: coupsLegaux(position.fen) },
      drawable: { enabled: false, visible: true, autoShapes: formes } });
    remplissage.style.height = `${essai.gain}%`;
    barre.classList.toggle("retournee", orientation === "black");
    boutonConseil.setAttribute("aria-pressed", conseil);
    debut.disabled = precedent.disabled = i === 0;
    suivant.disabled = fin.disabled = i === noeuds.length - 1;
    panneau.replaceChildren(...essai.panneau());
    if (conseil && position.meilleur) {
      panneau.firstChild.after(h("p", {}, "Meilleur coup maintenant : ", h("b", {}, francais(position.meilleur)), ` (${evaluation(position.eval)}).`));
    }
    blocListe.hidden = noeuds.length < 2;
    const decalage = essai.demiCoup % 2; // 1 si la première position est aux Noirs de jouer
    const elements = noeuds.slice(1).flatMap((n, k) => {
      const demiCoup = essai.demiCoup + k + 1;
      const b = h("button", { type: "button", "aria-current": k + 1 === i && "true", onclick: () => essai.aller(k + 1) }, francais(n.san), n.classe ? symbole(n.classe) : null);
      if (demiCoup % 2) return [h("span", {}, `${(demiCoup + 1) / 2}.`), b];
      return k === 0 && decalage ? [h("span", {}, `${demiCoup / 2}.`), h("span", {}, "…"), b] : [b];
    });
    liste.replaceChildren(...elements);
    const actif = liste.querySelector("[aria-current]");
    liste.scrollTop = actif ? actif.offsetTop - liste.clientHeight / 2 : 0;
    try {
      localStorage.setItem(STOCKAGE, JSON.stringify({ fen: noeuds[0].fen, coups: noeuds.slice(1).map((n) => n.uci), orientation }));
    } catch { /* stockage bloqué : l'analyse vaut pour cette visite */ }
  }

  async function deplacer(orig, dest) {
    const promotion = await choisirPromotion(essai.position.fen, orig, dest);
    if (promotion === null) return afficher();
    const uci = orig + dest + promotion;
    // Rejouer le coup suivant de la liste ne doit pas effacer ce qui vient après.
    if (essai.noeuds[essai.i + 1]?.uci === uci) return essai.aller(essai.i + 1);
    essai.jouer(uci);
  }

  function demanderPosition() {
    const champ = h("textarea", { rows: 6, "aria-label": "Position FEN ou partie PGN", spellcheck: "false" }), erreur = h("p", { role: "alert" });
    const fenetre = h("dialog", { "aria-label": "Charger une position" }, h("form", { onsubmit: (e) => {
      e.preventDefault();
      try {
        const lue = lire(champ.value);
        fenetre.close();
        ouvrir(lue);
      } catch (e2) { erreur.textContent = e2.message; }
    } }, h("h2", {}, "Charger une position"),
    h("p.note", {}, "Colle une position FEN ou une partie PGN. Sur Chess.com, tu les trouves avec le bouton « Partager » d'une partie."),
    champ, erreur,
    h("div.actualiser", {}, h("button.bouton.principal", {}, "Charger"), bouton("Annuler", () => fenetre.close()))));
    fenetre.addEventListener("close", () => fenetre.remove());
    document.body.append(fenetre);
    fenetre.showModal();
  }

  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]")) return;
    const cible = { ArrowLeft: essai.i - 1, ArrowRight: essai.i + 1, Home: 0, End: essai.noeuds.length - 1 }[e.key];
    if (cible === undefined) return;
    e.preventDefault();
    essai.aller(cible);
  }, { signal });
  signal.addEventListener("abort", () => { essai.fermer(); document.querySelector("dialog[open]")?.close(); });

  // Une position demandée par l'adresse, sinon l'analyse laissée en cours, sinon la position de départ.
  let depart = { fen: DEFAULT_POSITION, coups: [] };
  try {
    if (position.length) {
      depart = lire(decodeURIComponent(position.join("/")).replaceAll("_", " "));
      orientation = couleur === "noirs" ? "black" : "white";
      history.replaceState(null, "", "#/analyse"); // en revenant ici, on retrouvera l'analyse en cours
    } else {
      const garde = JSON.parse(localStorage.getItem(STOCKAGE));
      if (garde) {
        const jeu = new Chess(garde.fen);
        for (const uci of garde.coups) jeu.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        depart = garde;
        orientation = garde.orientation === "black" ? "black" : "white";
      }
    }
  } catch { depart = { fen: DEFAULT_POSITION, coups: [] }; }
  ouvrir(depart);
}
