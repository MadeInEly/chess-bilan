// Visualiseur : échiquier, navigation coup par coup, courbe d'évaluation et explications.
import { Chessground } from "../../vendor/chessground/chessground.min.js";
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

  const echiquier = h("div.echiquier"), remplissage = h("i");
  const barre = h("div.barre-eval", { "aria-hidden": "true" }, remplissage);
  const haut = h("div.joueur"), bas = h("div.joueur");
  const explication = h("div.bloc.explication", { "aria-live": "polite" });
  const courbe = courbeEvaluation(positions, (i) => aller(i));
  const boutons = positions.slice(1).map((p, i) =>
    h("button", { type: "button", onclick: () => aller(i + 1) }, francais(p.san), symbole(p.classe)));
  const liste = h("div.coups", {}, boutons.flatMap((b, i) => (i % 2 ? [b] : [h("span", {}, `${i / 2 + 1}.`), b])));
  const fleche = (texte, nom, action) => h("button.bouton.fleche", { type: "button", title: nom, "aria-label": nom, onclick: action }, texte);
  const debut = fleche("«", "Début", () => aller(0)), precedent = fleche("‹", "Coup précédent", () => aller(index - 1));
  const suivant = fleche("›", "Coup suivant", () => aller(index + 1)), fin = fleche("»", "Fin", () => aller(dernier));
  const mesFautes = positions.flatMap((p, i) => (i % 2 === camp && FAUTES.includes(p.classe) ? [i] : []));

  page.replaceChildren(
    h("h1", {}, `${RESULTATS[partie.resultat]} contre ${partie.adversaire}`),
    h("p.note", {}, [CADENCES[partie.cadence], date(partie.fin), partie.ouverture, partie.motif].filter(Boolean).join(" · "), " · ",
      h("a", { href: partie.url }, "voir sur Chess.com")),
    h("div.partie", {},
      h("div", {}, haut, h("div.avec-barre", {}, barre, echiquier), bas,
        h("div.navigation", {}, debut, precedent, suivant, fin,
          h("button.bouton", { type: "button", onclick: retourner }, "Retourner"),
          h("button.bouton", { type: "button", disabled: !mesFautes.length,
            onclick: () => aller(mesFautes.find((i) => i > index) ?? mesFautes[0]) }, "Ma faute suivante"))),
      h("div", {}, explication,
        h("div.bloc", {}, h("h2", {}, "Évaluation"), courbe.element),
        dernier > 0 && h("div.bloc", {}, liste),
        h("div.bloc", {}, tableauComptes()))));

  const plateau = Chessground(echiquier, { viewOnly: true, orientation, coordinates: true, animation: { duration: 180 } });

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
        h("p.note", {}, "Utilise les flèches du clavier, les boutons ou la courbe pour parcourir la partie.")];
    }
    const prec = positions[index - 1];
    const lignes = [h("p.titre-coup", {}, symbole(p.classe),
      h("span", {}, `${suite([p.san], index)} : ${CLASSES[p.classe].nom.toLowerCase()}`),
      h("span.score", {}, p.san.endsWith("#") ? "échec et mat" : evaluation(p.eval)))];
    if (FAUTES.includes(p.classe) && prec.meilleur) {
      lignes.push(
        h("p", {}, "Stockfish préférait ", h("b", {}, francais(prec.meilleur)), ` (${evaluation(prec.eval)}). `,
          `Ce coup coûte ${Math.round(p.perte)} points de chances de gain.`),
        h("p", {}, "Ligne principale : ", suite(prec.variante, index)),
        h("button.bouton", { type: "button", "aria-pressed": String(avant), onclick: () => { avant = !avant; afficher(); } },
          avant ? "Revenir après le coup" : "Voir la position avant le coup"));
    } else if (p.classe !== "meilleur" && prec.meilleur) {
      lignes.push(h("p.note", {}, `Meilleur coup selon Stockfish : ${francais(prec.meilleur)}.`));
    }
    return lignes;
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

  function afficher() {
    const montree = positions[avant ? index - 1 : index];
    plateau.set({ fen: montree.fen, turnColor: trait(montree.fen), lastMove: cases(montree.uci), orientation,
      check: /[+#]$/.test(montree.san ?? ""), drawable: { enabled: false, visible: true, autoShapes: formes() } });
    remplissage.style.height = `${montree.gain}%`;
    barre.classList.toggle("retournee", orientation === "black");
    haut.replaceChildren(...joueur(orientation === "black"));
    bas.replaceChildren(...joueur(orientation === "white"));
    explication.replaceChildren(...expliquer());
    courbe.placer(index);
    debut.disabled = precedent.disabled = index === 0;
    suivant.disabled = fin.disabled = index === dernier;
    boutons.forEach((b, i) => (i + 1 === index ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    // Défile dans la liste seulement, sans déplacer la page.
    const actif = boutons[index - 1];
    liste.scrollTop = actif ? actif.offsetTop - liste.clientHeight / 2 : 0;
  }

  function aller(i) {
    index = Math.max(0, Math.min(dernier, i));
    avant = false;
    history.replaceState(null, "", `#/partie/${id}/${index}`); // lien direct vers ce coup
    afficher();
  }

  function retourner() {
    orientation = orientation === "white" ? "black" : "white";
    afficher();
  }

  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const cible = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: dernier }[e.key];
    if (cible === undefined) return;
    e.preventDefault();
    aller(cible);
  }, { signal });

  afficher();
}
