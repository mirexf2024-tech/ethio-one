(() => {
  const KEY = "ethioOneWelcomeShown";
  const params = new URLSearchParams(window.location.search);
  const forceWelcome = params.get("welcome") === "1";
  try {
    if (!forceWelcome && sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, "1");
  } catch {}
  const mount = () => {
    if (!document.body || document.getElementById("ethio-welcome-splash")) return;
    const style = document.createElement("style");
    style.textContent = `
      #ethio-welcome-splash{position:fixed;inset:0;z-index:999990;display:grid;place-items:center;overflow:auto;padding:24px 18px;background:#dcecff;color:#082b60}
      #ethio-welcome-splash:before{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,rgba(245,250,255,.78) 0%,rgba(239,247,255,.46) 42%,rgba(4,26,61,.12) 100%),url("https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Abenezer_shewag_addis_001.jpg/1280px-Abenezer_shewag_addis_001.jpg") 18% center/cover no-repeat;filter:saturate(.82)}
      #ethio-welcome-splash:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(4,20,45,.28) 0%,rgba(4,20,45,.12) 45%,rgba(4,20,45,.52) 100%)}
      #ethio-welcome-splash .welcome-content{background:rgba(248,252,255,.9);border:1px solid rgba(255,255,255,.86);border-radius:26px;padding:clamp(18px,3vh,30px);box-shadow:0 20px 65px rgba(3,24,58,.25);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px)}
      #ethio-welcome-splash .welcome-cityscape{position:absolute;left:0;bottom:0;width:100%;height:34vh;min-height:180px;opacity:.2;pointer-events:none}\n      #ethio-welcome-splash .welcome-content{position:relative;z-index:1;width:min(100%,520px);display:grid;justify-items:center;text-align:center;gap:clamp(12px,2.5vh,22px);padding:clamp(18px,3vh,30px);animation:ethio-welcome-enter .8s cubic-bezier(.2,.8,.2,1) both}
      #ethio-welcome-splash .welcome-logo{display:block;width:min(100%,560px);max-height:min(48vh,390px);height:auto;aspect-ratio:auto;object-fit:contain;border-radius:10px;filter:drop-shadow(0 14px 28px #0004);animation:ethio-welcome-logo 1.2s ease both}
      #ethio-welcome-splash .welcome-wordmark{font:900 clamp(34px,9vw,48px)/1 system-ui,sans-serif;letter-spacing:.055em;text-shadow:0 4px 18px #0005}
      #ethio-welcome-splash .welcome-wordmark span{color:#ffd33f}
      #ethio-welcome-splash .welcome-line{width:76px;height:4px;border-radius:9px;background:linear-gradient(90deg,#fff0a4,#e4a900);box-shadow:0 0 22px #f4c74388}
      #ethio-welcome-splash .welcome-tagline{max-width:390px;font:750 clamp(12px,3.2vw,15px)/1.6 system-ui,sans-serif;letter-spacing:.14em;color:#f5e4ad;text-transform:uppercase}
      #ethio-welcome-splash .welcome-copy{max-width:390px;margin:0;color:#183b68;font:600 clamp(14px,3.5vw,17px)/1.65 system-ui,sans-serif}
      #ethio-welcome-splash .welcome-actions{width:min(100%,340px);display:grid;gap:12px;margin-top:8px}
      #ethio-welcome-splash .welcome-action{min-height:50px;display:flex;align-items:center;justify-content:center;border-radius:999px;padding:13px 22px;text-decoration:none;font:800 15px system-ui,sans-serif;transition:transform .18s ease,box-shadow .18s ease}
      #ethio-welcome-splash .welcome-action:focus-visible{outline:3px solid #fff;outline-offset:4px}
      #ethio-welcome-splash .welcome-action.primary{background:linear-gradient(100deg,#ffe36a,#f5bd19);color:#10244a;box-shadow:0 9px 28px #0005}
      #ethio-welcome-splash .welcome-action.secondary{border:1.5px solid #17427a;background:#fff;color:#103466}
      #ethio-welcome-splash .welcome-action:hover{transform:translateY(-2px)}
      #ethio-welcome-splash .welcome-footer{color:#25466f;font:700 10px/1.5 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase}
      @keyframes ethio-welcome-enter{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}
      @keyframes ethio-welcome-logo{from{opacity:0;transform:scale(.82)}to{opacity:1;transform:scale(1)}}
      @keyframes ethio-welcome-orbit{to{transform:rotate(360deg)}}
      @media(max-height:700px){#ethio-welcome-splash .welcome-logo{width:min(100%,460px);max-height:38vh}#ethio-welcome-splash .welcome-content{gap:10px;padding:8px 0}#ethio-welcome-splash .welcome-copy{font-size:13px}}
      @media(prefers-reduced-motion:reduce){#ethio-welcome-splash .welcome-content,#ethio-welcome-splash .welcome-logo{animation:none!important}}
    `;
    document.head.appendChild(style);
    const splash=document.createElement("section");
    splash.id="ethio-welcome-splash";
    splash.setAttribute("role","region");
    splash.setAttribute("aria-label","Welcome to ETHIO ONE");
    splash.innerHTML='<div class="welcome-content"><img class="welcome-logo" src="/ETHIO%20ONE%20logo%20identity%20(1).png" alt="Official ETHIO ONE logo"><p class="welcome-copy">Welcome to Ethiopia’s Digital World! Tajaajiloota dijitaalaa hedduu bakka tokkotti argadhu.</p><div class="welcome-actions"><a class="welcome-action primary" href="/auth.html">Get Started&nbsp; →</a><a class="welcome-action secondary" href="/auth.html#login">Sign In</a></div><div class="welcome-footer">Secure · Connected · Made for Ethiopia</div><div style="font:500 9px/1.4 system-ui,sans-serif;color:#496487">Addis Ababa skyline photo: Abshewaga · CC BY-SA 4.0</div></div>';
    document.body.appendChild(splash);
  };
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",mount,{once:true}); else mount();
})();