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
      #ethio-welcome-splash{position:fixed;inset:0;z-index:999990;display:grid;place-items:center;overflow:auto;padding:24px 18px;background:#071b36;color:#102a4f}
      #ethio-welcome-splash:before{content:"";position:absolute;inset:0;background-image:url("https://upload.wikimedia.org/wikipedia/commons/2/2a/Abenezer_shewag_addis_001.jpg");background-size:cover;background-position:12% center;background-repeat:no-repeat;filter:none}
      #ethio-welcome-splash:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(3,15,32,.12) 0%,rgba(3,15,32,.08) 48%,rgba(3,15,32,.38) 100%);pointer-events:none}
      #ethio-welcome-splash .welcome-content{position:relative;z-index:1;width:min(100%,520px);display:grid;justify-items:center;gap:clamp(12px,2.5vh,20px);padding:clamp(16px,3vh,26px);background:rgba(255,255,255,.96);border:1px solid rgba(255,255,255,.95);border-radius:22px;box-shadow:0 16px 48px rgba(0,0,0,.24);text-align:center}
      #ethio-welcome-splash .welcome-logo{display:block;width:min(100%,480px);height:auto;max-height:42vh;object-fit:contain;border-radius:14px}
      #ethio-welcome-splash .welcome-copy{max-width:410px;margin:0;color:#102e5c;font:750 clamp(16px,4vw,21px)/1.45 system-ui,sans-serif}
      #ethio-welcome-splash .welcome-actions{width:min(100%,340px);display:grid;gap:11px;margin-top:2px}
      #ethio-welcome-splash .welcome-action{min-height:50px;display:flex;align-items:center;justify-content:center;border-radius:999px;padding:13px 22px;text-decoration:none;font:800 15px system-ui,sans-serif}
      #ethio-welcome-splash .welcome-action.primary{background:linear-gradient(100deg,#ffe36a,#f5bd19);color:#10244a;box-shadow:0 7px 18px rgba(8,38,84,.18)}
      #ethio-welcome-splash .welcome-action.secondary{border:1.5px solid #16437c;background:#fff;color:#103466}
      #ethio-welcome-splash .welcome-footer{color:#345477;font:650 10px/1.5 system-ui,sans-serif;letter-spacing:.08em}
      #ethio-welcome-splash .welcome-credit{color:#fff;font:500 9px/1.4 system-ui,sans-serif;text-shadow:0 1px 4px #000;position:relative;z-index:1;margin-top:8px;text-align:center}
      @media(max-height:700px){#ethio-welcome-splash .welcome-content{gap:10px;padding:12px}#ethio-welcome-splash .welcome-logo{max-height:34vh}#ethio-welcome-splash .welcome-copy{font-size:15px}}
      @media(prefers-reduced-motion:reduce){#ethio-welcome-splash *{scroll-behavior:auto!important}}
    `;
    document.head.appendChild(style);
    const splash = document.createElement("section");
    splash.id = "ethio-welcome-splash";
    splash.setAttribute("role", "region");
    splash.setAttribute("aria-label", "Welcome to ETHIO ONE");
    splash.innerHTML = '<div class="welcome-content"><img class="welcome-logo" src="/ethio-one-official-logo-lockup.jpg" alt="ETHIO ONE official logo: Ethiopia map with three people, ETHIO ONE, One Identity. Many Possibilities."><p class="welcome-copy">Welcome to Ethiopia’s Digital World!</p><div class="welcome-actions"><a class="welcome-action primary" href="/auth.html">Get Started&nbsp; →</a><a class="welcome-action secondary" href="/auth.html#login">Sign In</a></div><div class="welcome-footer">ONE IDENTITY. MANY POSSIBILITIES.</div></div><div class="welcome-credit">Addis Ababa night skyline · CBE Headquarters · Photo: Abshewaga / CC BY-SA 4.0</div>';
    document.body.appendChild(splash);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();