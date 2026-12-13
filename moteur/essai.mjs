// Vérifie que le moteur compilé répond. Usage : node essai.mjs <dossier contenant stockfish.js>
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const dossier = resolve(process.argv[2]);
process.argv.length = 2; // sinon Node transmet le dossier à Stockfish comme une commande
const { default: Stockfish } = await import(pathToFileURL(`${dossier}/stockfish.js`));
const reseau = gunzipSync(readFileSync(`${dossier}/stockfish.data.gz`));
const limite = setTimeout(() => { console.error("Pas de réponse du moteur"); process.exit(1); }, 120_000);

const moteur = await Stockfish({
  getPreloadedPackage: () => reseau.buffer.slice(reseau.byteOffset, reseau.byteOffset + reseau.byteLength),
  printErr: (ligne) => console.error(ligne),
  print: (ligne) => {
    if (!ligne.startsWith("info depth") || ligne.startsWith("info depth 14 ")) console.log(ligne);
    if (!ligne.startsWith("bestmove")) return;
    clearTimeout(limite);
    // Mat du couloir en un coup : un moteur en état de marche joue Ta8.
    const correct = ligne.startsWith("bestmove a1a8");
    console.log(correct ? "Moteur opérationnel" : "Réponse inattendue");
    process.exit(correct ? 0 : 1);
  },
});
for (const ligne of ["uci", "setoption name Threads value 2", "position fen 6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "go depth 14"]) {
  moteur.ccall("commande", null, ["string"], [ligne]);
}
