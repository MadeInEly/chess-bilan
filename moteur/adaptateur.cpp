// Relie la page web à Stockfish sans modifier une seule ligne de ses sources.
//
// Stockfish lit ses commandes UCI sur std::cin, qui n'existe pas dans un navigateur. Ce
// fichier, lié à côté des sources officielles, remplace le tampon de std::cin par une file
// d'attente : la page y dépose des lignes avec commande(), Stockfish les lit normalement.
//
// Stockfish étant sous licence GPL-3.0, ce fichier l'est aussi.

#include <emscripten.h>

#include <condition_variable>
#include <iostream>
#include <mutex>
#include <streambuf>
#include <string>

namespace {

class FileDeCommandes: public std::streambuf {
   public:
    void ajouter(const char* ligne) {
        {
            std::lock_guard<std::mutex> garde(verrou);
            attente += ligne;
            attente += '\n';
        }
        signal.notify_one();
    }

   protected:
    // Appelé quand Stockfish a tout lu : attend la commande suivante. Le main() de Stockfish
    // tourne dans son propre thread (PROXY_TO_PTHREAD), la page n'est donc pas bloquée.
    int_type underflow() override {
        std::unique_lock<std::mutex> garde(verrou);
        signal.wait(garde, [this] { return !attente.empty(); });
        lecture.swap(attente);
        attente.clear();
        setg(lecture.data(), lecture.data(), lecture.data() + lecture.size());
        return traits_type::to_int_type(*gptr());
    }

   private:
    std::mutex              verrou;
    std::condition_variable signal;
    std::string             attente, lecture;
};

FileDeCommandes file;

// Exécuté avant le main() de Stockfish.
const bool branche = (std::cin.rdbuf(&file), true);

}  // namespace

extern "C" EMSCRIPTEN_KEEPALIVE void commande(const char* ligne) { file.ajouter(ligne); }
