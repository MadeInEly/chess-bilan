// Essai de coups dans le visualiseur : une variante jouée à la main à partir d'une position de
// la partie, évaluée par Stockfish. La partie elle-même n'est jamais modifiée.
// La page d'analyse libre utilise la même classe, à partir d'une position quelconque.
import { Chess } from "../vendor/chess.js/chess.js";
import { Annulee, annuler, demarrer, etatMoteur, evaluer, pret } from "./moteur.js";
import { CLASSES, evaluation, francais, h, nombre, suite, symbole } from "./outils.js";

/** Probabilité de gain des Blancs, de 0 à 100 : même formule que scripts/classement.py. */
export function probaGain(e) {
  const cp = "mat" in e ? (e.mat > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, e.cp));
  return 100 / (1 + Math.exp(-0.00368208 * cp));
}

/** Même règle que classer() dans scripts/classement.py. */
function classer(perte, estMeilleur, seuils) {
  if (estMeilleur) return "meilleur";
  const faute = ["gaffe", "erreur", "imprecision"].find((c) => perte >= seuils[c]);
  return faute ?? (perte < seuils.excellent ? "excellent" : "bon");
}

/** Coups légaux au format de chessground : Map(case de départ -> cases d'arrivée). */
export function coupsLegaux(fen) {
  const legaux = new Map();
  for (const { from, to } of new Chess(fen).moves({ verbose: true })) {
    if (!legaux.has(from)) legaux.set(from, []);
    if (!legaux.get(from).includes(to)) legaux.get(from).push(to);
  }
  return legaux;
}

/** Demande la pièce de promotion s'il y a lieu. Renvoie "", "q", "r", "b" ou "n", ou null si on annule. */
export function choisirPromotion(fen, orig, dest) {
  const possibles = new Chess(fen).moves({ verbose: true }).some((c) => c.from === orig && c.to === dest && c.promotion);
  if (!possibles) return Promise.resolve("");
  const pieces = { q: "Dame", r: "Tour", b: "Fou", n: "Cavalier" };
  const fenetre = h("dialog", { "aria-label": "Promotion" }, h("form", { method: "dialog" }, h("h2", {}, "Promouvoir en"),
    h("div.actualiser", {}, Object.entries(pieces).map(([valeur, nom]) => h("button.bouton", { value: valeur }, nom)))));
  document.body.append(fenetre);
  return new Promise((fini) => {
    fenetre.addEventListener("close", () => { fenetre.remove(); fini(fenetre.returnValue || null); });
    fenetre.showModal();
  });
}

/**
 * Une variante qui part de `racine` (position de la partie, déjà évaluée).
 * `demiCoup` est le numéro de la racine ; `afficher` redessine la page ; `quitter` ramène à la partie.
 * Avec `libre`, il n'y a pas de partie : la racine est évaluée comme le reste, et `coups` peut déjà contenir une suite.
 */
export class Essai {
  constructor({ racine, demiCoup, profondeur, seuils, afficher, quitter, libre = false, coups = [] }) {
    Object.assign(this, { demiCoup, profondeur, seuils, afficher, quitter, libre });
    this.noeuds = [{ ...racine, gain: racine.eval && probaGain(racine.eval) }];
    this.i = 0;
    coups.forEach((uci) => this.ajouter(uci));
    this.ferme = false;
    this.erreur = "";
    this.telechargement = null; // taille en Mo si Stockfish attend l'accord de l'utilisateur
    this.progres = h("span"); // mis à jour sans redessiner tout le panneau
  }

  get position() { return this.noeuds[this.i]; }

  /** Dernière probabilité de gain connue, pour la barre d'évaluation. */
  get gain() {
    return this.noeuds.slice(0, this.i + 1).findLast((n) => n.gain !== undefined)?.gain ?? 50;
  }

  /** Ajoute un coup à la place de ce qui suivait dans la variante. */
  ajouter(uci) {
    const jeu = new Chess(this.position.fen);
    const coup = jeu.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    this.noeuds = [...this.noeuds.slice(0, this.i + 1), { fen: jeu.fen(), uci: coup.lan, san: coup.san }];
    this.i++;
  }

  jouer(uci) {
    this.ajouter(uci);
    this.afficher();
    this.evaluer();
  }

  /** Va au coup n de la variante ; avant le premier, on revient à la partie. */
  aller(n) {
    if (n < 1 && !this.libre) return this.quitter();
    this.i = Math.max(0, Math.min(n, this.noeuds.length - 1));
    this.afficher();
  }

  fermer() {
    this.ferme = true;
    annuler();
  }

  async charger() {
    this.erreur = "";
    this.telechargement = null;
    this.progres.textContent = "Démarrage de Stockfish…";
    this.afficher();
    await demarrer((part) => {
      this.progres.textContent = part < 1 ? `Téléchargement de Stockfish : ${Math.round(part * 100)} %` : "Démarrage de Stockfish…";
    });
  }

  /** Évalue les coups de la variante qui ne le sont pas encore. `accord` : téléchargement accepté. */
  async evaluer(accord = false) {
    try {
      if (!pret()) {
        const { taille, enCache } = await etatMoteur();
        if (this.ferme) return;
        if (!enCache && !accord) {
          this.telechargement = Math.round(taille / 1e6);
          this.afficher();
          return;
        }
        await this.charger();
      }
      // Le coup précédent doit être évalué d'abord : la perte se mesure par rapport à lui.
      const branche = this.noeuds;
      for (let k = 0; k < branche.length; k++) {
        const noeud = branche[k], precedent = branche[k - 1];
        if (k ? noeud.classe : noeud.eval) continue;
        if (!this.noeuds.includes(noeud)) return; // coup remplacé entre-temps
        this.progres.textContent = branche.length > 3 ? `Stockfish analyse les coups : ${k} sur ${branche.length - 1}` : "Stockfish réfléchit…";
        const resultat = await evaluer(noeud.fen, this.profondeur, (info) => {
          if (noeud === this.position) this.progres.textContent = `Stockfish réfléchit : ${evaluation(info.eval)}, profondeur ${info.profondeur} sur ${this.profondeur}`;
        });
        if (this.ferme) return;
        Object.assign(noeud, resultat, { gain: probaGain(resultat.eval) });
        if (!k) {
          this.afficher();
          continue;
        }
        const sens = precedent.fen.split(" ")[1] === "w" ? 1 : -1;
        const estMeilleur = noeud.uci === precedent.meilleur_uci;
        noeud.perte = estMeilleur ? 0 : Math.max(0, sens * (precedent.gain - noeud.gain));
        noeud.classe = classer(noeud.perte, estMeilleur, this.seuils);
        this.afficher();
      }
    } catch (erreur) {
      if (this.ferme || erreur instanceof Annulee) return;
      console.error(erreur);
      this.erreur = erreur.message;
      this.afficher();
    }
  }

  /** Ce qu'on attend de Stockfish : un accord pour le télécharger, un nouvel essai, ou sa réponse. */
  attente() {
    if (this.erreur) {
      return [h("p", {}, `${this.erreur}.`), h("button.bouton", { type: "button", onclick: () => this.evaluer(true) }, "Réessayer")];
    }
    if (this.telechargement) {
      return [h("p", {}, `Pour juger tes coups, le site doit télécharger Stockfish : ${nombre(this.telechargement)} Mo, une seule fois sur cet appareil.`),
        h("button.bouton.principal", { type: "button", onclick: () => this.evaluer(true) }, "Télécharger Stockfish")];
    }
    return [h("p", {}, this.progres)];
  }

  /** Panneau de la position de départ d'une analyse libre. */
  panneauRacine() {
    const { eval: valeur, variante } = this.position;
    const enCours = this.erreur || this.telechargement || this.progres.textContent;
    return [h("p.titre-coup", {}, this.demiCoup % 2 ? "Aux Noirs de jouer" : "Aux Blancs de jouer", valeur && h("span.score", {}, evaluation(valeur))),
      ...(valeur || !enCours ? [h("p", {}, "Déplace une pièce pour commencer.")] : this.attente()),
      variante?.length && h("p", {}, "Suite attendue : ", suite(variante, this.demiCoup + 1))].filter(Boolean);
  }

  /** Pastille et flèche à dessiner sur l'échiquier. */
  formes() {
    const { classe, uci } = this.position, precedent = this.noeuds[this.i - 1];
    if (!classe) return [];
    const formes = [{ orig: uci.slice(2, 4), label: { text: CLASSES[classe].symbole, fill: CLASSES[classe].couleur } }];
    if (["imprecision", "erreur", "gaffe"].includes(classe) && precedent.meilleur_uci) {
      formes.push({ orig: precedent.meilleur_uci.slice(0, 2), dest: precedent.meilleur_uci.slice(2, 4), brush: "green" });
    }
    return formes;
  }

  /** Contenu du panneau d'explication. */
  panneau() {
    if (!this.i) return this.panneauRacine();
    const noeud = this.position, precedent = this.noeuds[this.i - 1];
    const numero = this.demiCoup + this.i;
    const texte = suite([noeud.san], numero);
    const lignes = this.libre ? [] : [h("p.note", {}, "Ton essai, la partie n'est pas modifiée")];
    if (noeud.classe) {
      lignes.push(h("p.titre-coup", {}, symbole(noeud.classe), h("span", {}, `${texte} : ${CLASSES[noeud.classe].nom.toLowerCase()}`),
        h("span.score", {}, noeud.san.endsWith("#") ? "échec et mat" : evaluation(noeud.eval))));
      if (noeud.classe !== "meilleur" && precedent.meilleur) {
        lignes.push(h("p", {}, "Stockfish préférait ", h("b", {}, francais(precedent.meilleur)), ` (${evaluation(precedent.eval)}).`,
          noeud.perte >= 1 ? ` Ce coup coûte ${Math.round(noeud.perte)} points de chances de gain.` : " La différence est négligeable."));
      }
      if (noeud.variante?.length) lignes.push(h("p", {}, "Suite attendue : ", suite(noeud.variante, numero + 1)));
    } else {
      lignes.push(h("p.titre-coup", {}, texte), ...this.attente());
    }
    lignes.push(
      !this.libre && this.noeuds.length > 2 && h("div.variante", {}, this.noeuds.slice(1).map((n, k) =>
        h("button.bouton", { type: "button", "aria-current": k + 1 === this.i && "true", onclick: () => this.aller(k + 1) },
          k === 0 || (this.demiCoup + k + 1) % 2 ? suite([n.san], this.demiCoup + k + 1) : francais(n.san)))),
      h("div.actualiser", {},
        !this.libre && h("button.bouton", { type: "button", onclick: () => this.quitter() }, "Revenir à la partie"),
        noeud.meilleur_uci && h("button.bouton", { type: "button", onclick: () => this.jouer(noeud.meilleur_uci) }, "Jouer la réponse de Stockfish")));
    return lignes.filter(Boolean);
  }
}
