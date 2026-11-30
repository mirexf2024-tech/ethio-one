(() => {
  const style = document.createElement("style");
  style.textContent = `
    #ethio-one-loader{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:linear-gradient(145deg,#061a35,#082b59);opacity:1;visibility:visible;transition:opacity .28s ease,visibility .28s ease}
    #ethio-one-loader.is-hidden{opacity:0;visibility:hidden;pointer-events:none}
    #ethio-one-loader .loader-inner{display:grid;justify-items:center;gap:16px;color:#fff;font:700 12px/1.4 system-ui,sans-serif;letter-spacing:.16em}
    #ethio-one-loader .logo-wrap{position:relative;width:82px;height:82px;display:grid;place-items:center}
    #ethio-one-loader .logo-wrap:before{content:"";position:absolute;inset:0;border:2px solid #ffffff22;border-top-color:#d9a928;border-right-color:#d9a928;border-radius:50%;animation:ethio-loader-spin 1.15s linear infinite}
    #ethio-one-loader img{width:54px;height:54px;object-fit:contain;animation:ethio-loader-pulse 1.5s ease-in-out infinite}
    #ethio-one-loader .loader-name{color:#fff}
    #ethio-one-loader .loader-name b{color:#e3bd4d}
    @keyframes ethio-loader-spin{to{transform:rotate(360deg)}}
    @keyframes ethio-loader-pulse{0%,100%{transform:scale(.94);opacity:.82}50%{transform:scale(1.04);opacity:1}}
    @media(prefers-reduced-motion:reduce){#ethio-one-loader .logo-wrap:before,#ethio-one-loader img{animation:none}}
  `;
  document.head.appendChild(style);
  const mount = () => {
    if (document.getElementById("ethio-one-loader")) return;
    const overlay = document.createElement("div");
    overlay.id = "ethio-one-loader";
    overlay.setAttribute("role","status");
    overlay.setAttribute("aria-label","ETHIO ONE is loading");
    overlay.innerHTML = '<div class="loader-inner"><div class="logo-wrap"><img src="/ETHIO%20ONE%20logo%20identity.png" alt="ETHIO ONE"></div><div class="loader-name">ETHIO <b>ONE</b></div></div>';
    document.body.appendChild(overlay);
    const hide = () => { overlay.classList.add("is-hidden"); window.setTimeout(() => overlay.remove(), 360); };
    window.addEventListener("load", () => window.setTimeout(hide, 320), {once:true});
    window.setTimeout(hide, 10000);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, {once:true});
  else mount();
  window.EthioLoading = {
    show() { mount(); const el=document.getElementById("ethio-one-loader"); if(el) el.classList.remove("is-hidden"); },
    hide() { const el=document.getElementById("ethio-one-loader"); if(el){el.classList.add("is-hidden");window.setTimeout(()=>el.remove(),360);} }
  };
})();