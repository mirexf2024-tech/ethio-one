(() => {
  const KEY = "ethioOneWelcomeShown";
  const forceWelcome = new URLSearchParams(window.location.search).get("welcome") === "1";
  try {
    if (!forceWelcome && sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, "1");
  } catch {}
  const mount = () => {
    if (!document.body || document.getElementById("ethio-welcome-splash")) return;
    const style = document.createElement("style");
    style.textContent = `
      #ethio-welcome-splash{position:fixed;inset:0;z-index:999990;display:grid;place-items:center;overflow:auto;padding:24px 18px;background:#071b36 url("https://upload.wikimedia.org/wikipedia/commons/2/2a/Abenezer_shewag_addis_001.jpg") 12% center/cover no-repeat;color:#fff;isolation:isolate}
      #ethio-welcome-splash:before{content:none}
      #ethio-welcome-splash:after{content:"";position:absolute;inset:0;z-index:0;background:linear-gradient(180deg,rgba(3,15,32,.06) 0%,rgba(3,15,32,.12) 55%,rgba(3,15,32,.48) 100%);pointer-events:none}
      #ethio-welcome-splash .welcome-content{position:relative;z-index:1;isolation:auto;width:min(100%,520px);display:grid;justify-items:center;gap:clamp(12px,2.5vh,20px);padding:0;background:transparent;border:0;border-radius:0;box-shadow:none;text-align:center}
      #ethio-welcome-splash .welcome-logo{display:block;width:min(100%,520px);height:auto;max-height:44vh;object-fit:contain;display:block;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;mix-blend-mode:normal!important;filter:drop-shadow(0 5px 16px rgba(0,0,0,.20))}
      #ethio-welcome-splash .welcome-copy{max-width:410px;margin:0;padding:0;border:0;border-radius:0;background:transparent;color:#fff;font:italic 500 clamp(17px,4.4vw,23px)/1.4 Georgia,serif;letter-spacing:.01em;text-shadow:0 2px 9px rgba(0,0,0,.78);box-shadow:none} #ethio-welcome-splash .welcome-tagline{max-width:410px;margin:0;padding:10px 20px;border:1px solid rgba(255,211,74,.82);border-radius:14px;background:linear-gradient(110deg,rgba(5,27,63,.94),rgba(8,44,91,.9));color:#ffd84a;font:900 clamp(16px,4vw,21px)/1.4 system-ui,sans-serif;letter-spacing:.045em;text-shadow:0 1px 2px rgba(0,0,0,.65);box-shadow:0 8px 22px rgba(0,0,0,.28)}
      #ethio-welcome-splash .welcome-actions{width:min(100%,340px);display:grid;gap:11px;margin-top:2px}
      #ethio-welcome-splash .welcome-action{min-height:50px;display:flex;align-items:center;justify-content:center;border-radius:999px;padding:13px 22px;text-decoration:none;font:800 15px system-ui,sans-serif}
      #ethio-welcome-splash .welcome-action.primary{background:linear-gradient(100deg,#ffe36a,#f5bd19);color:#10244a;box-shadow:0 7px 18px rgba(8,38,84,.28)}
      #ethio-welcome-splash .welcome-action.secondary{border:1.5px solid rgba(255,255,255,.92);background:rgba(5,28,62,.48);color:#fff}
      #ethio-welcome-splash .welcome-footer{display:none}
      @media(max-height:700px){#ethio-welcome-splash .welcome-content{gap:10px}#ethio-welcome-splash .welcome-logo{max-height:34vh}#ethio-welcome-splash .welcome-copy{font-size:15px}#ethio-welcome-splash .welcome-tagline{font-size:15px;padding:9px 16px}}
      @media(prefers-reduced-motion:reduce){#ethio-welcome-splash *{scroll-behavior:auto!important}}
    `;
    document.head.appendChild(style);
    const splash = document.createElement("section");
    splash.id = "ethio-welcome-splash";
    splash.setAttribute("role", "region");
    splash.setAttribute("aria-label", "Welcome to ETHIO ONE");
    splash.innerHTML = '<div class="welcome-content"><img class="welcome-logo" src="/ethio-one-logo-transparent.png" alt="ETHIO ONE official logo: Ethiopia map with three people, ETHIO ONE, One Identity. Many Possibilities."><p class="welcome-tagline">ONE IDENTITY. MANY POSSIBILITIES.</p><p class="welcome-copy">Welcome to Ethiopia’s Digital World!</p><div class="welcome-actions"><a class="welcome-action primary" href="/auth.html">Get Started&nbsp; →</a><a class="welcome-action secondary" href="/auth.html#login">Sign In</a></div></div>';
    document.body.appendChild(splash);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();