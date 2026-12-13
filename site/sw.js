// Service worker : ajoute à chaque fichier du site deux en-têtes d'isolation.
//
// Stockfish utilise plusieurs threads, et les navigateurs ne l'autorisent que sur une page
// isolée (en-têtes COOP et COEP). GitHub Pages ne permet pas de régler ses en-têtes : on les
// ajoute donc ici.
//
// Il demande aussi au navigateur de vérifier que ses fichiers sont à jour, pour ne jamais
// mélanger deux versions du site. Un fichier inchangé n'est pas retéléchargé (réponse 304).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evenement) => evenement.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (evenement) => {
  const { request } = evenement;
  // Chess.com et GitHub sont appelés directement, sans passer par ici.
  const adresse = new URL(request.url);
  if (adresse.origin !== location.origin) return;
  // Le dossier du moteur change de nom à chaque version : son cache est toujours bon.
  const options = adresse.pathname.includes("/moteur/sf_") ? {} : { cache: "no-cache" };
  evenement.respondWith(fetch(request, options).then((reponse) => {
    // Réponses opaques (redirections) ou sans contenu : impossibles à reconstruire.
    if (reponse.status === 0 || [204, 205, 304].includes(reponse.status)) return reponse;
    const headers = new Headers(reponse.headers);
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers });
  }));
});
