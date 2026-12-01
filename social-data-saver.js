(function () {
  "use strict";
  const saverOn = () => localStorage.getItem("ethioSocialDataSaver") === "on";
  const autoplayOn = () => localStorage.getItem("ethioSocialAutoplay") !== "off";

  function applyMedia(root) {
    const saver = saverOn();
    document.documentElement.dataset.ethioDataSaver = saver ? "on" : "off";
    const nodes = [];
    if (root && root.nodeType === 1 && root.matches && root.matches("img,video")) nodes.push(root);
    if (root && root.querySelectorAll) nodes.push(...root.querySelectorAll("img,video"));
    if (root === document) nodes.push(...document.querySelectorAll("img,video"));

    for (const media of nodes) {
      if (media.tagName === "IMG") {
        if (saver) {
          media.loading = "lazy";
          media.decoding = "async";
          media.setAttribute("fetchpriority", "low");
        }
        continue;
      }
      if (media.tagName !== "VIDEO") continue;
      if (saver) {
        if (media.autoplay || media.hasAttribute("autoplay")) media.dataset.ethioAutoplayBlocked = "1";
        media.autoplay = false;
        media.removeAttribute("autoplay");
        media.preload = "none";
        if (!media.paused) media.pause();
      } else {
        if (media.dataset.ethioAutoplayBlocked === "1" && autoplayOn()) {
          media.autoplay = true;
          media.setAttribute("autoplay", "");
          delete media.dataset.ethioAutoplayBlocked;
        }
        if (media.preload === "none") media.preload = "metadata";
      }
    }
  }

  window.ethioSocialApplyDataSaver = () => applyMedia(document);
  applyMedia(document);
  if (typeof MutationObserver === "function") {
    const observer = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) applyMedia(node);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
  window.addEventListener("storage", event => {
    if (event.key === "ethioSocialDataSaver" || event.key === "ethioSocialAutoplay") applyMedia(document);
  });
})();