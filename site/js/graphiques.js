// Graphiques SVG écrits à la main : aucune bibliothèque externe.
import { CLASSES, FAUTES, date, evaluation, francais, h, nombre, pluriel, pourcent, s } from "./outils.js";

/**
 * Redessine un graphique à chaque changement de largeur, pour garder des textes lisibles
 * (un simple viewBox les réduirait sur mobile).
 */
function adaptable(conteneur, dessiner) {
  let largeur = 0;
  new ResizeObserver(([entree]) => {
    const nouvelle = Math.round(entree.contentRect.width);
    if (nouvelle && nouvelle !== largeur) dessiner((largeur = nouvelle));
  }).observe(conteneur);
  return conteneur;
}

function placerBulle(bulle, x, largeur, texte) {
  bulle.hidden = false;
  bulle.textContent = texte;
  const demi = bulle.offsetWidth / 2;
  bulle.style.left = `${Math.max(0, Math.min(largeur - 2 * demi, x - demi))}px`;
}

/** Barre victoires / nulles / défaites. `fine` : version pour les lignes de tableau. */
export function barreResultats(total, fine = false) {
  const parts = [["victoire", "victoire", total.victoires], ["nulle", "nulle", total.nulles], ["defaite", "défaite", total.defaites]];
  const texte = parts.map(([, nom, n]) => pluriel(n, nom)).join(", ");
  const barre = h(`div.segments${fine ? ".fine" : ""}`, { role: "img", "aria-label": texte, title: texte },
    parts.filter(([, , n]) => n).map(([cle, , n]) => h(`i.f-${cle}`, { style: `flex:${n}` })));
  if (fine) return barre;
  return h("div", {}, barre, h("div.legende", {}, parts.map(([cle, nom, n]) =>
    h("span", {}, h(`i.f-${cle}`), h("b", {}, nombre(n)), ` ${nom}${n > 1 ? "s" : ""} (${pourcent((100 * n) / total.parties, 0)})`))));
}

/** Barres horizontales de précision. lignes : [{nom, valeur}] */
export function barres(lignes) {
  return h("div.barres", {}, lignes.flatMap(({ nom, valeur }) => [
    h("span", {}, nom),
    h("div.piste", {}, valeur !== null && h("i", { style: `width:${valeur}%` })),
    h("b", {}, pourcent(valeur)),
  ]));
}

/** Courbe d'Elo d'une cadence. points : [[date, elo], ...] du plus ancien au plus récent. */
export function courbeElo(points, nom) {
  const bulle = h("div.bulle", { hidden: true });
  const boite = h("div.graphique", {}, bulle);
  const elos = points.map((p) => p[1]);
  const ecart = Math.max(...elos) - Math.min(...elos);
  const pas = [10, 20, 50, 100, 200, 500].find((p) => ecart / p <= 4) ?? 1000;
  const bas = Math.floor(Math.min(...elos) / pas) * pas;
  const haut = Math.max(bas + pas, Math.ceil(Math.max(...elos) / pas) * pas);
  const H = 190, marge = { haut: 24, droite: 12, bas: 22, gauche: 40 };

  return adaptable(boite, (L) => {
    const utile = L - marge.gauche - marge.droite;
    const x = (i) => marge.gauche + (i / Math.max(1, points.length - 1)) * utile;
    const y = (e) => H - marge.bas - ((e - bas) / (haut - bas)) * (H - marge.haut - marge.bas);
    const svg = s("svg", { height: H, role: "img", "aria-label": `Elo ${nom} : de ${elos[0]} à ${elos.at(-1)} en ${points.length} parties` });
    for (let e = bas; e <= haut; e += pas) {
      svg.append(s("line", { x1: marge.gauche, x2: L - marge.droite, y1: y(e), y2: y(e), stroke: "var(--grille)" }),
        s("text", { x: marge.gauche - 8, y: y(e) + 4, "text-anchor": "end" }, String(e)));
    }
    svg.append(
      s("text", { x: marge.gauche, y: H - 4 }, date(points[0][0])),
      s("text", { x: L - marge.droite, y: H - 4, "text-anchor": "end" }, date(points.at(-1)[0])),
      s("polyline", { points: points.map((p, i) => `${x(i)},${y(p[1])}`).join(" "), fill: "none", stroke: "var(--serie)", "stroke-width": 2, "stroke-linejoin": "round" }));
    const trait = s("line", { y1: marge.haut, y2: H - marge.bas, stroke: "var(--axe)", visibility: "hidden" });
    const point = s("circle", { r: 4.5, fill: "var(--serie)", stroke: "var(--surface)", "stroke-width": 2 });
    const montrer = (i) => { point.setAttribute("cx", x(i)); point.setAttribute("cy", y(points[i][1])); };
    montrer(points.length - 1);
    svg.append(trait, point);
    svg.addEventListener("pointermove", (evenement) => {
      const part = (evenement.clientX - svg.getBoundingClientRect().left - marge.gauche) / utile;
      const i = Math.max(0, Math.min(points.length - 1, Math.round(part * (points.length - 1))));
      montrer(i);
      trait.setAttribute("x1", x(i));
      trait.setAttribute("x2", x(i));
      trait.setAttribute("visibility", "visible");
      placerBulle(bulle, x(i), L, `${points[i][1]} · ${date(points[i][0])}`);
    });
    svg.addEventListener("pointerleave", () => {
      bulle.hidden = true;
      trait.setAttribute("visibility", "hidden");
      montrer(points.length - 1);
    });
    boite.querySelector("svg")?.remove();
    boite.append(svg);
  });
}

/**
 * Courbe d'évaluation d'une partie (probabilité de gain des Blancs). Un clic ouvre la position.
 * Renvoie l'élément et une fonction pour déplacer le repère.
 */
export function courbeEvaluation(positions, aller) {
  const bulle = h("div.bulle", { hidden: true });
  const boite = h("div.graphique.courbe", {}, bulle);
  const H = 120, fin = Math.max(1, positions.length - 1);
  let repere, L = 0, actuel = 0;
  const x = (i) => (i / fin) * L;
  const y = (gain) => H - (gain / 100) * H;
  const placer = (i) => {
    actuel = i;
    repere?.setAttribute("x1", x(i));
    repere?.setAttribute("x2", x(i));
  };
  adaptable(boite, (largeur) => {
    L = largeur;
    const ligne = positions.map((p, i) => `${x(i)},${y(p.gain)}`).join(" ");
    repere = s("line", { y1: 0, y2: H, stroke: "var(--serie)", "stroke-width": 2 });
    const svg = s("svg", { height: H, role: "img", "aria-label": "Courbe d'évaluation de la partie" },
      s("rect", { width: L, height: H, fill: "var(--courbe-noirs)" }),
      s("polygon", { points: `0,${H} ${ligne} ${L},${H}`, fill: "var(--courbe-blancs)" }),
      s("rect", { width: L, height: H, fill: "none", stroke: "var(--axe)" }),
      s("line", { x2: L, y1: H / 2, y2: H / 2, stroke: "#8a8a8a", "stroke-dasharray": "3 4" }),
      positions.flatMap((p, i) => FAUTES.includes(p.classe)
        ? [s("circle", { cx: x(i), cy: Math.max(5, Math.min(H - 5, y(p.gain))), r: 4.5, fill: CLASSES[p.classe].couleur, stroke: "var(--surface)", "stroke-width": 1.5 })]
        : []),
      repere);
    const indice = (e) => Math.max(0, Math.min(positions.length - 1, Math.round(((e.clientX - svg.getBoundingClientRect().left) / L) * fin)));
    svg.addEventListener("pointermove", (e) => {
      const i = indice(e), p = positions[i];
      const coup = i ? `${Math.ceil(i / 2)}${i % 2 ? "." : "…"} ${francais(p.san)}` : "Départ";
      const classe = FAUTES.includes(p.classe) ? ` · ${CLASSES[p.classe].nom}` : "";
      placerBulle(bulle, x(i), L, `${coup} · ${evaluation(p.eval)}${classe}`);
    });
    svg.addEventListener("pointerleave", () => { bulle.hidden = true; });
    svg.addEventListener("click", (e) => aller(indice(e)));
    boite.querySelector("svg")?.remove();
    boite.append(svg);
    placer(actuel);
  });
  return { element: boite, placer };
}
