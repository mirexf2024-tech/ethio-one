(() => {
  // Show the welcome screen to signed-out visitors, but never cover an authenticated dashboard.
  // sessionStorage is used by the Ethio ID client for the active browser-tab session.
  try {
    const hasAuthSession = Boolean(
      sessionStorage.getItem("ethioOneAccessToken") ||
      sessionStorage.getItem("ethioOneRefreshToken") ||
      sessionStorage.getItem("ethioOneCookieAuth")
    );
    if (hasAuthSession) return;
  } catch {}
  const mount = () => {
    if (!document.body || document.getElementById("ethio-welcome-splash")) return;
    const style = document.createElement("style");
    style.textContent = `
      #ethio-welcome-splash{position:fixed;inset:0;z-index:999990;display:grid;place-items:center;overflow:auto;padding:24px 18px;background:#071b36 url("https://upload.wikimedia.org/wikipedia/commons/2/2a/Abenezer_shewag_addis_001.jpg") 12% center/cover no-repeat;color:#fff;isolation:isolate}
      #ethio-welcome-splash:before{content:none}
      #ethio-welcome-splash:after{content:"";position:absolute;inset:0;z-index:0;background:linear-gradient(180deg,rgba(3,15,32,.06) 0%,rgba(3,15,32,.12) 55%,rgba(3,15,32,.48) 100%);pointer-events:none}
      #ethio-welcome-splash .welcome-content{position:relative;z-index:1;isolation:auto;width:min(100%,680px);display:grid;justify-items:center;gap:clamp(12px,2.5vh,20px);padding:0;background:transparent;border:0;border-radius:0;box-shadow:none;text-align:center} #ethio-welcome-splash .welcome-content:before{content:"";position:absolute;z-index:-1;top:-12px;left:50%;transform:translateX(-50%);width:min(116%,720px);height:clamp(220px,56vh,460px);pointer-events:none;background:radial-gradient(ellipse at center,rgba(3,18,48,.94) 0%,rgba(3,18,48,.78) 48%,rgba(3,18,48,.24) 74%,rgba(3,18,48,0) 88%)}
      #ethio-welcome-splash .welcome-logo-wrap{position:relative;width:min(100%,680px);aspect-ratio:3/1;isolation:isolate}
      #ethio-welcome-splash .welcome-logo-wrap:before{content:"";position:absolute;z-index:0;top:75%;left:40%;width:42.2%;height:8.2%;border-radius:3px;background:linear-gradient(90deg,#b8860b 0%,#f5d061 25%,#ffd700 50%,#e5b83b 75%,#aa771c 100%);box-shadow:0 2px 6px rgba(0,0,0,.35);pointer-events:none}
      #ethio-welcome-splash .welcome-logo{position:relative;z-index:1;display:block;width:100%;height:100%;max-height:58vh;object-fit:contain;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;mix-blend-mode:normal!important;filter:drop-shadow(0 5px 16px rgba(0,0,0,.34))}
      #ethio-welcome-splash .welcome-copy{max-width:410px;margin:0;padding:0;border:0;border-radius:0;background:transparent;color:#fff;font:italic 500 clamp(17px,4.4vw,23px)/1.4 Georgia,serif;letter-spacing:.01em;text-shadow:0 2px 9px rgba(0,0,0,.78);box-shadow:none}
      #ethio-welcome-splash .welcome-actions{width:min(100%,340px);display:grid;gap:11px;margin-top:2px}
      #ethio-welcome-splash .welcome-action{min-height:50px;display:flex;align-items:center;justify-content:center;border-radius:999px;padding:13px 22px;text-decoration:none;font:800 15px system-ui,sans-serif}
      #ethio-welcome-splash .welcome-action.primary{background:linear-gradient(100deg,#ffe36a,#f5bd19);color:#10244a;box-shadow:0 7px 18px rgba(8,38,84,.28)}
      #ethio-welcome-splash .welcome-action.secondary{border:1.5px solid rgba(255,255,255,.92);background:rgba(5,28,62,.48);color:#fff}
      #ethio-welcome-splash .welcome-footer{display:none}
      @media(max-height:700px){#ethio-welcome-splash .welcome-content{gap:10px}#ethio-welcome-splash .welcome-logo-wrap{width:min(100%,620px)}#ethio-welcome-splash .welcome-logo{max-height:48vh}#ethio-welcome-splash .welcome-copy{font-size:15px}}
      @media(prefers-reduced-motion:reduce){#ethio-welcome-splash *{scroll-behavior:auto!important}}
    `;
    document.head.appendChild(style);
    const splash = document.createElement("section");
    splash.id = "ethio-welcome-splash";
    splash.setAttribute("role", "region");
    splash.setAttribute("aria-label", "Welcome to ETHIO ONE");
    splash.innerHTML = '<div class="welcome-content"><div class="welcome-logo-wrap"><img class="welcome-logo" src="/ethio-one-logo-transparent.png" alt="ETHIO ONE official logo: Ethiopia map with three people, ETHIO ONE, One Identity. Many Possibilities."></div><p class="welcome-copy">Welcome to Ethiopia’s Digital World!</p><div class="welcome-actions"><a class="welcome-action primary" href="/auth.html">Get Started&nbsp; →</a><a class="welcome-action secondary" href="/auth.html#login">Sign In</a></div></div>';
    document.body.appendChild(splash);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();