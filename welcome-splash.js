(() => {
  const KEY = "ethioOneWelcomeShown";
  try { if (sessionStorage.getItem(KEY)) return; sessionStorage.setItem(KEY, "1"); } catch {}
  const mount = () => {
    if (!document.body || document.getElementById("ethio-welcome-splash")) return;
    const style = document.createElement("style");
    style.textContent = `
      #ethio-welcome-splash{position:fixed;inset:0;z-index:99990;display:grid;place-items:center;overflow:hidden;padding:24px;background:radial-gradient(ellipse at 50% 36%,#174b7d 0%,#0b315d 42%,#04172f 100%);color:#fff;opacity:1;visibility:visible;transition:opacity .55s ease,visibility .55s ease}
      #ethio-welcome-splash.is-leaving{opacity:0;visibility:hidden;pointer-events:none}
      #ethio-welcome-splash:before,#ethio-welcome-splash:after{content:"";position:absolute;width:min(82vw,540px);aspect-ratio:1;border:1px solid #d9a92835;border-radius:50%;animation:ethio-welcome-orbit 14s linear infinite}
      #ethio-welcome-splash:after{width:min(65vw,420px);border-style:dashed;border-color:#ffffff20;animation-direction:reverse;animation-duration:20s}
      #ethio-welcome-splash .welcome-content{position:relative;z-index:1;display:grid;justify-items:center;text-align:center;gap:15px;animation:ethio-welcome-enter .9s cubic-bezier(.2,.8,.2,1) both}
      #ethio-welcome-splash .welcome-logo{width:clamp(104px,25vw,148px);height:auto;filter:drop-shadow(0 16px 34px #0007);animation:ethio-welcome-logo 2.1s ease-in-out both}
      #ethio-welcome-splash .welcome-wordmark{font:850 clamp(25px,6vw,38px)/1 system-ui,sans-serif;letter-spacing:.08em}
      #ethio-welcome-splash .welcome-wordmark span{color:#f0c54c}
      #ethio-welcome-splash .welcome-tagline{font:600 11px/1.6 system-ui,sans-serif;letter-spacing:.2em;color:#d8e5f4;text-transform:uppercase;opacity:0;animation:ethio-welcome-copy .7s ease .55s forwards}
      #ethio-welcome-splash .welcome-line{width:54px;height:3px;border-radius:9px;background:linear-gradient(90deg,#f8df8a,#d9a928);transform:scaleX(0);animation:ethio-welcome-line .6s ease .35s forwards}
      #ethio-welcome-splash .welcome-skip{position:absolute;z-index:2;bottom:max(26px,env(safe-area-inset-bottom));border:1px solid #ffffff55;border-radius:999px;background:#ffffff10;color:#fff;padding:10px 18px;font:650 12px system-ui,sans-serif;cursor:pointer}
      @keyframes ethio-welcome-enter{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}
      @keyframes ethio-welcome-logo{0%{opacity:0;transform:scale(.72) rotate(-9deg)}65%{opacity:1;transform:scale(1.06) rotate(2deg)}100%{transform:scale(1) rotate(0)}}
      @keyframes ethio-welcome-copy{to{opacity:1}}
      @keyframes ethio-welcome-line{to{transform:scaleX(1)}}
      @keyframes ethio-welcome-orbit{to{transform:rotate(360deg)}}
      @media(prefers-reduced-motion:reduce){#ethio-welcome-splash:before,#ethio-welcome-splash:after,#ethio-welcome-splash .welcome-content,#ethio-welcome-splash .welcome-logo,#ethio-welcome-splash .welcome-tagline,#ethio-welcome-splash .welcome-line{animation:none!important;opacity:1!important;transform:none!important}}
    `;
    document.head.appendChild(style);
    const splash=document.createElement("section");
    splash.id="ethio-welcome-splash";
    splash.setAttribute("role","dialog");
    splash.setAttribute("aria-label","Welcome to ETHIO ONE");
    splash.innerHTML='<div class="welcome-content"><img class="welcome-logo" src="/icons/ethio-one-app.svg" alt="ETHIO ONE logo"><div class="welcome-wordmark">ETHIO <span>ONE</span></div><div class="welcome-line"></div><div class="welcome-tagline">ONE IDENTITY. MANY POSSIBILITIES.</div></div><button class="welcome-skip" type="button">Continue →</button>';
    document.body.appendChild(splash);
    let closed=false;
    const close=()=>{if(closed)return;closed=true;splash.classList.add("is-leaving");window.setTimeout(()=>splash.remove(),600);};
    splash.querySelector("button").addEventListener("click",close);
    window.setTimeout(close,2600);
  };
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",mount,{once:true}); else mount();
})();