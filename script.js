/* Homepage behavior: PWA install button. */

(function () {
  const installButton = document.querySelector(".install-button");
  const installHint = document.querySelector(".install-hint");
  let deferredPrompt = null;

  /* Chromium-based browsers expose the install prompt. Show the button;
     in other browsers the hint line is shown instead. */
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;

    if (installButton) {
      installButton.hidden = false;
      installButton.addEventListener("click", async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        installButton.hidden = true;
        if (installHint) installHint.hidden = true;
      });
    }

    if (installHint) installHint.hidden = true;
  });

  window.addEventListener("appinstalled", () => {
    if (installButton) installButton.hidden = true;
    if (installHint) installHint.hidden = true;
  });
  /* Duplicate cards for seamless loop; clones are presentational copies,
     hidden from assistive technology and removed from the tab order. */
  const track = document.getElementById("carouselTrack");
  if (track) {
    const cards = Array.from(track.children);
    cards.forEach(card => {
      const clone = card.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      clone.setAttribute("tabindex", "-1");
      track.appendChild(clone);
    });
  }
})();