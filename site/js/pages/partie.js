// Visualiseur : échiquier, navigation coup par coup, courbe d'évaluation et explications.
// On peut aussi déplacer les pièces pour essayer d'autres coups (voir essai.js).
import { Chessground } from "../../vendor/chessground/chessground.min.js";
import { Essai, choisirPromotion, coupsLegaux } from "../essai.js";
import { courbeEvaluation } from "../graphiques.js";
import { CADENCES, CLASSES, FAUTES, RESULTATS, date, evaluation, francais, h, pendule, pourcent, suite, symbole } from "../outils.js";

export const cases = (uci) => (uci ? [uci.slice(0, 2), uci.slice(2, 4)] : []);
export const trait = (fen) => (fen.split(" ")[1] === "w" ? "white" : "black");

export async function visualiseur(donnees, page, [id, coup], signal) {
  const reponse = await fetch(`data/games/${encodeURIComponent(id)}.json`, { signal });
  if (!reponse.ok) throw new Error("Cette partie n'a pas encore été analysée.");
  const partie = await reponse.json();
  const { positions } = partie;
  const dernier = positions.length - 1;
  const camp = partie.couleur === "blancs" ? 1 : 0; // parité de mes demi-coups
  let index = Math.max(0, Math.min(dernier, Number(coup) || 0));
  let avant = false; // vrai : on montre la position d'avant la faute
  let orientation = camp ? "white" : "black";
  let conseil = false; // vrai : on montre mon meilleur coup (bouton « Meilleur coup »)
  let essai = null; // variante jouée à la main, ou null quand on suit la partie

  const echiquier = h("div.echiquier"), remplissage = h("i");
  const barre = h("div.barre-eval", { "aria-hidden": "true" }, remplissage);
  const haut = h("div.joueur"), bas = h("div.joueur");
  const explication = h("div.bloc.explication", { "aria-live": "polite" });
  const courbe = courbeEvaluation(positions, (i) => aller(i));
  const boutons = positions.slice(1).map((p, i) =>
    h("button", { type: "button", onclick: () => aller(i + 1) }, francais(p.san), symbole(p.classe)));
  const liste = h("div.coups", {}, boutons.flatMap((b, i) => (i % 2 ? [b] : [h("span", {}, `${i / 2 + 1}.`), b])));
  const fleche = (texte, nom, action) => h("button.bouton.fleche", { type: "button", title: nom, "aria-label": nom, onclick: action }, texte);
  const debut = fleche("«", "Début", () => naviguer("debut")), precedent = fleche("‹", "Coup précédent", () => naviguer("precedent"));
  const suivant = fleche("›", "Coup suivant", () => naviguer("suivant")), fin = fleche("»", "Fin", () => naviguer("fin"));
  const boutonConseil = h("button.bouton", { type: "button", onclick: () => { conseil = !conseil; avant = false; afficher(); } }, "Meilleur coup");
  const mesFautes = positions.flatMap((p, i) => (i % 2 === camp && FAUTES.includes(p.classe) ? [i] : []));

  page.replaceChildren(
    h("h1", {}, `${RESULTATS[partie.resultat]} contre ${partie.adversaire}`),
    h("p.note", {}, [CADENCES[partie.cadence], date(partie.fin), partie.ouverture, partie.motif].filter(Boolean).join(" · "), " · ",
      h("a", { href: partie.url }, "voir sur Chess.com")),
    h("div.partie", {},
      h("div", {}, haut, h("div.avec-barre", {}, barre, echiquier), bas,
        h("div.navigation", {}, debut, precedent, suivant, fin, boutonConseil,
          h("button.bouton", { type: "button", onclick: retourner }, "Retourner"),
          h("button.bouton", { type: "button", disabled: !mesFautes.length,
            onclick: () => aller(mesFautes.find((i) => i > index) ?? mesFautes[0]) }, "Ma faute suivante"))),
      h("div", {}, explication,
        h("div.bloc", {}, h("h2", {}, "Évaluation"), courbe.element),
        dernier > 0 && h("div.bloc", {}, liste),
        h("div.bloc", {}, tableauComptes()))));

  const plateau = Chessground(echiquier, { orientation, coordinates: true, animation: { duration: 180 },
    premovable: { enabled: false }, movable: { free: false, events: { after: deplacer } } });

  function tableauComptes() {
    const compter = (parite) => (classe) => positions.filter((p, i) => i && i % 2 === parite && p.classe === classe).length;
    const moi = compter(camp), lui = compter(1 - camp);
    return h("table.comptes", {},
      h("thead", {}, h("tr", {}, h("th"), h("th.num", {}, "Moi"), h("th.num", {}, "Adversaire"))),
      h("tbody", {}, h("tr", {}, h("td", {}, "Précision"), h("td.num", {}, pourcent(partie.precision)), h("td.num", {}, pourcent(partie.precision_adversaire))),
        Object.entries(CLASSES).map(([cle, c]) => h("tr", {}, h("td", {}, symbole(cle), c.pluriel), h("td.num", {}, moi(cle)), h("td.num", {}, lui(cle))))));
  }

  function joueur(blancs) {
    const moi = blancs === (camp === 1);
    const elo = moi ? partie.elo : partie.elo_adversaire;
    // Dernière pendule connue de ce camp à ce moment de la partie.
    let i = index;
    while (i > 0 && (i % 2 === 1) !== blancs) i--;
    return [h("span", {}, h("b", {}, moi ? donnees.pseudo : partie.adversaire), elo ? ` (${elo})` : ""),
      h("span.pendule", {}, pendule(i > 0 ? positions[i].pendule : undefined))];
  }

  function expliquer() {
    const p = positions[index];
    if (!index) {
      return [h("p.titre-coup", {}, "Position de départ"),
        h("p.note", {}, "Utilise les flèches du clavier, les boutons ou la courbe pour parcourir la partie. Déplace une pièce pour essayer un coup.")];
    }
    const prec = positions[index - 1];
    const lignes = [h("p.titre-coup", {}, symbole(p.classe),
      h("span", {}, `${suite([p.san], index)} : ${CLASSES[p.classe].nom.toLowerCase()}`),
      h("span.score", {}, p.san.endsWith("#") ? "échec et mat" : evaluation(p.eval)))];
    if (FAUTES.includes(p.classe) && prec.meilleur) {
      lignes.push(
        h("p", {}, "Stockfish préférait ", h("b", {}, francais(prec.meilleur)), ` (${evaluation(prec.eval)}). `,
          `Ce coup coûte ${Math.round(p.perte)} points de chances de gain.`),
        h("p", {}, "Ligne principale : ", suite(prec.variante, index)));
    } else if (p.classe !== "meilleur" && prec.meilleur) {
      lignes.push(h("p.note", {}, `Meilleur coup selon Stockfish : ${francais(prec.meilleur)}.`));
    }
    if (avant) lignes.push(h("p", {}, "Position avant ce coup : déplace une pièce pour en essayer un autre."));
    lignes.push(h("button.bouton", { type: "button", onclick: () => { avant = !avant; afficher(); } },
      avant ? "Revenir après le coup" : "Essayer un autre coup"));
    return lignes;
  }

  /**
   * Position où chercher mon meilleur coup : la dernière où c'était à moi de jouer. C'est donc la position
   * affichée, ou celle d'avant si je viens de jouer. Renvoie son rang dans la partie ou dans l'essai,
   * ou -1 s'il n'y en a pas (encore).
   */
  function rangConseil() {
    const noeuds = essai ? essai.noeuds : positions;
    for (let k = essai ? essai.i : index; k >= 0; k--) {
      if (trait(noeuds[k].fen) !== (camp ? "white" : "black")) continue;
      if (essai && k > 0 && !noeuds[k].classe) return -1; // Stockfish n'a pas fini
      if (noeuds[k].meilleur_uci) return k; // absent si la partie est finie : on remonte à mon coup d'avant
    }
    return -1;
  }

  /** Panneau du bouton « Meilleur coup ». `joue` : le coup réellement joué dans cette position, s'il y en a un. */
  function conseiller(rang, position, joue) {
    const numero = (essai ? essai.demiCoup : 0) + rang + 1;
    const lignes = [h("p.note", {}, "Ce que tu pouvais jouer ici, selon Stockfish"),
      h("p.titre-coup", {}, symbole("meilleur"), h("span", {}, suite([position.meilleur], numero)),
        h("span.score", {}, position.meilleur.endsWith("#") ? "échec et mat" : evaluation(position.eval)))];
    if (joue?.uci === position.meilleur_uci) {
      lignes.push(h("p", {}, essai ? "C'est le coup de ton essai." : "C'est le coup que tu as joué, bravo !"));
    } else if (joue?.classe) {
      lignes.push(h("p", {}, essai ? "Dans ton essai, tu as joué " : "Dans la partie, tu as joué ", h("b", {}, francais(joue.san)),
        ` (${CLASSES[joue.classe].nom.toLowerCase()})`, joue.perte >= 1 ? `, ce qui coûte ${Math.round(joue.perte)} points de chances de gain.` : "."));
    }
    if (position.variante?.length > 1) lignes.push(h("p", {}, "Suite attendue : ", suite(position.variante, numero)));
    lignes.push(h("div.actualiser", {},
      h("button.bouton", { type: "button", onclick: () => jouerDepuis(rang, position.meilleur_uci) }, "Jouer ce coup"),
      h("button.bouton", { type: "button", onclick: () => { conseil = false; afficher(); } }, "Fermer")));
    return lignes;
  }

  /** Flèche verte : mon meilleur coup. Flèche rouge : le coup joué, s'il est différent. */
  function formesConseil(position, joue) {
    const fleches = [[position.meilleur_uci, "green"]];
    if (joue && joue.uci !== position.meilleur_uci) fleches.unshift([joue.uci, "red"]);
    return fleches.map(([uci, brush]) => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush }));
  }

  /** Flèche verte : coup de Stockfish. Flèche rouge : coup joué. Pastille : classement. */
  function formes() {
    if (!index) return [];
    const p = positions[index], prec = positions[index - 1];
    const resultat = [];
    if (FAUTES.includes(p.classe) && prec.meilleur_uci) {
      const [orig, dest] = cases(prec.meilleur_uci);
      resultat.push({ orig, dest, brush: "green" });
    }
    const [orig, dest] = cases(p.uci);
    resultat.push(avant
      ? { orig, dest, brush: "red" }
      : { orig: dest, label: { text: CLASSES[p.classe].symbole, fill: CLASSES[p.classe].couleur } });
    return resultat;
  }

  /** Rang de la position affichée, dans l'essai s'il y en a un, sinon dans la partie. */
  function rangMontre() {
    if (conseil) return rangConseil();
    return essai ? essai.i : avant ? index - 1 : index;
  }

  function afficher() {
    const rang = rangConseil(), noeuds = essai ? essai.noeuds : positions;
    if (rang < 0) conseil = false;
    const montree = noeuds[rangMontre()], joue = noeuds[rang + 1];
    const couleur = trait(montree.fen);
    plateau.set({ fen: montree.fen, turnColor: couleur, lastMove: cases(montree.uci), orientation,
      check: /[+#]$/.test(montree.san ?? ""), movable: { color: couleur, dests: coupsLegaux(montree.fen) },
      drawable: { enabled: false, visible: true, autoShapes: conseil ? formesConseil(montree, joue) : essai ? essai.formes() : formes() } });
    remplissage.style.height = `${essai && !conseil ? essai.gain : montree.gain}%`;
    barre.classList.toggle("retournee", orientation === "black");
    haut.replaceChildren(...joueur(orientation === "black"));
    bas.replaceChildren(...joueur(orientation === "white"));
    explication.replaceChildren(...(conseil ? conseiller(rang, montree, joue) : essai ? essai.panneau() : expliquer()));
    boutonConseil.disabled = rang < 0;
    boutonConseil.setAttribute("aria-pressed", conseil);
    courbe.placer(index);
    debut.disabled = precedent.disabled = !essai && index === 0;
    suivant.disabled = fin.disabled = essai ? essai.i === essai.noeuds.length - 1 : index === dernier;
    boutons.forEach((b, i) => (i + 1 === index ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    // Défile dans la liste seulement, sans déplacer la page.
    const actif = boutons[index - 1];
    liste.scrollTop = actif ? actif.offsetTop - liste.clientHeight / 2 : 0;
  }

  /** Va à un coup de la partie, en quittant l'essai en cours s'il y en a un. */
  function aller(i) {
    fermerEssai();
    index = Math.max(0, Math.min(dernier, i));
    avant = false;
    history.replaceState(null, "", `#/partie/${id}/${index}`); // lien direct vers ce coup
    afficher();
  }

  /** Les boutons et le clavier parcourent la partie, ou l'essai quand il y en a un. */
  function naviguer(ou) {
    const [ici, bout] = essai ? [essai.i, essai.noeuds.length - 1] : [index, dernier];
    conseil = false;
    const cible = { debut: 0, precedent: ici - 1, suivant: ici + 1, fin: bout }[ou];
    if (essai) essai.aller(cible);
    else aller(cible);
  }

  function fermerEssai() {
    essai?.fermer();
    essai = null;
    conseil = false;
  }

  /** Une pièce a été déplacée sur l'échiquier. */
  async function deplacer(orig, dest) {
    const rang = rangMontre();
    const promotion = await choisirPromotion((essai ? essai.noeuds : positions)[rang].fen, orig, dest);
    if (promotion === null) return afficher(); // choix annulé : la pièce revient à sa place
    jouerDepuis(rang, orig + dest + promotion);
  }

  /** Joue un coup à partir d'une position de l'essai en cours, ou de la partie (ce qui commence un essai). */
  function jouerDepuis(rang, uci) {
    conseil = false;
    if (essai) {
      essai.i = rang;
    } else {
      // C'est le coup de la partie : on avance simplement.
      if (positions[rang + 1]?.uci === uci) return aller(rang + 1);
      // On retrouvera cette position exacte en quittant l'essai.
      essai = new Essai({
        racine: positions[rang], demiCoup: rang, profondeur: partie.profondeur, seuils: donnees.seuils,
        afficher: () => { if (!signal.aborted) afficher(); },
        quitter: () => { fermerEssai(); afficher(); },
      });
    }
    essai.jouer(uci);
  }

  function retourner() {
    orientation = orientation === "white" ? "black" : "white";
    afficher();
  }

  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (document.querySelector("dialog[open]")) return;
    const ou = { ArrowLeft: "precedent", ArrowRight: "suivant", Home: "debut", End: "fin" }[e.key];
    if (!ou) return;
    e.preventDefault();
    naviguer(ou);
  }, { signal });
  signal.addEventListener("abort", fermerEssai);

  afficher();
}
