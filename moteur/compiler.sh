#!/usr/bin/env bash
# Compile le Stockfish officiel en WebAssembly, pour l'analyse libre dans le navigateur.
#
# Usage : moteur/compiler.sh <version, par exemple sf_19>
# Résultat : site/moteur/<version>-<empreinte>/ et site/moteur/version.json (non versionnés).
#
# Les sources viennent du dépôt official-stockfish/Stockfish et ne sont pas modifiées. La cible
# wasm32 et l'option --preload-file sont celles de leur propre intégration continue.
set -euo pipefail

VERSION=$1
EMSDK=7.0.5
ICI=$(cd "$(dirname "$0")" && pwd)
SORTIE="$ICI/../site/moteur"
# Le dossier change de nom si la version ou la recette change : pas de mélange dans les caches.
NOM="$VERSION-$(cat "$ICI/adaptateur.cpp" "$ICI/compiler.sh" | sha256sum | cut -c 1-8)"

if [ -f "$SORTIE/$NOM/stockfish.wasm" ] && grep -q "\"$NOM\"" "$SORTIE/version.json"; then
  echo "Moteur $NOM déjà compilé"
  exit 0
fi

TRAVAIL=$(mktemp -d)
git clone --quiet --depth 1 --branch "$VERSION" https://github.com/official-stockfish/Stockfish.git "$TRAVAIL/stockfish"
git clone --quiet --depth 1 --branch "$EMSDK" https://github.com/emscripten-core/emsdk.git "$TRAVAIL/emsdk"
"$TRAVAIL/emsdk/emsdk" install "$EMSDK" > /dev/null
"$TRAVAIL/emsdk/emsdk" activate "$EMSDK" > /dev/null
set +u
# shellcheck disable=SC1091
source "$TRAVAIL/emsdk/emsdk_env.sh" 2> /dev/null
set -u

em++ -std=c++17 -O3 -pthread -c "$ICI/adaptateur.cpp" -o "$TRAVAIL/adaptateur.o"
cd "$TRAVAIL/stockfish/src"
make net
RESEAU=$(grep -oE 'nn-[0-9a-f]+\.nnue' evaluate.h | head -n 1)
OPTIONS=(
  "$TRAVAIL/adaptateur.o"
  --preload-file "$RESEAU"
  -sPROXY_TO_PTHREAD            # main() dans un thread à part : il peut attendre sans figer la page
  -sDEFAULT_PTHREAD_STACK_SIZE=3MB
  -sMODULARIZE -sEXPORT_ES6     # s'importe comme un module JavaScript
  -sEXPORTED_RUNTIME_METHODS=ccall
)
COMPCXX=em++ make -j"$(nproc)" build ARCH=wasm32 EXTRALDFLAGS="${OPTIONS[*]}"

mkdir -p "$TRAVAIL/resultat"
cp stockfish.js stockfish.wasm ../Copying.txt "$TRAVAIL/resultat/"
gzip -9 -c stockfish.data > "$TRAVAIL/resultat/stockfish.data.gz"
node "$ICI/essai.mjs" "$TRAVAIL/resultat"

# L'ancien moteur n'est remplacé qu'une fois le nouveau vérifié.
rm -rf "$SORTIE"
mkdir -p "$SORTIE"
cp -r "$TRAVAIL/resultat" "$SORTIE/$NOM"
TAILLE=$(stat -c %s "$SORTIE/$NOM/stockfish.data.gz")
printf '{"dossier":"%s","version":"%s","taille":%s}\n' "$NOM" "$VERSION" "$TAILLE" > "$SORTIE/version.json"
ls -l "$SORTIE/$NOM"
rm -rf "$TRAVAIL"
