/* ═══════════════════════════════════════════════════════════
   LEADVOX · TEMA DO WEBCHAT (nova LeadVox)
   O widget /webchat-leadvox.js é gerado pela nova LeadVox
   (Configurações → Integrações → Webchat) com o visual padrão azul.
   Este arquivo veste o widget com a cara da LeadVox sem mexer nele:
   se o widget for gerado de novo, basta trocar /webchat-leadvox.js.
   ═══════════════════════════════════════════════════════════ */
(function(){
  var VERDE = "#2be87b", VERDE2 = "#1fd06a", NAVY = "#070d1c", NAVY2 = "#0b1328", NAVY3 = "#101d3a";
  var LOGO = "/diagnostico/logo-leadvox.png";
  var CSS = ''
    /* botão flutuante */
    + '#channel-chat-widget #channel-chat-button{background:linear-gradient(135deg,' + VERDE + ',' + VERDE2 + ') !important;box-shadow:0 8px 24px rgba(43,232,123,.35),0 0 0 4px rgba(43,232,123,.12) !important;width:62px !important;height:62px !important}'
    + '#channel-chat-widget #channel-chat-button img{display:none !important}'
    + '#channel-chat-button .lvw-ic{width:30px;height:30px;color:' + NAVY + '}'
    + '#channel-chat-widget.chat-open #channel-chat-button .lvw-ic-chat{display:none}'
    + '#channel-chat-widget:not(.chat-open) #channel-chat-button .lvw-ic-x{display:none}'
    /* chamada "Precisa de ajuda?" */
    + '.lvw-dica{position:fixed;right:92px;bottom:30px;z-index:9997;max-width:240px;background:#fff;color:#1f2933;font:500 14px/1.4 "DM Sans",system-ui,sans-serif;padding:12px 34px 12px 14px;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.25);cursor:pointer;opacity:0;transform:translateY(8px);transition:opacity .35s,transform .35s;pointer-events:none}'
    + '.lvw-dica.on{opacity:1;transform:none;pointer-events:auto}'
    + '.lvw-dica b{display:block;color:' + NAVY + ';font-weight:700}'
    + '.lvw-dica button{position:absolute;top:6px;right:8px;background:none;border:0;color:#9ca3af;font-size:16px;cursor:pointer;line-height:1}'
    /* janela */
    + '#channel-chat-container{border-radius:18px !important;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.45) !important;border:1px solid rgba(43,232,123,.25);font-family:"DM Sans",system-ui,sans-serif;width:360px !important}'
    + '#channel-chat-header{background:linear-gradient(135deg,' + NAVY + ',' + NAVY3 + ') !important;border-bottom:2px solid ' + VERDE + ';padding:14px 16px !important;gap:10px}'
    + '#channel-chat-header h3{display:flex;flex-direction:column;gap:2px;font-size:0 !important;line-height:1}'
    + '#channel-chat-header h3 img{height:26px;width:auto;display:block}'
    + '#channel-chat-header h3 small{font-size:12px;font-weight:500;color:' + VERDE + ';display:flex;align-items:center;gap:6px;margin-top:4px}'
    + '#channel-chat-header h3 small:before{content:"";width:7px;height:7px;border-radius:50%;background:' + VERDE + ';box-shadow:0 0 0 3px rgba(43,232,123,.25)}'
    + '#channel-chat-session{display:none !important}'
    + '#channel-chat-header button{color:#cfe8dc !important}'
    + '#channel-chat-header button:hover{color:' + VERDE + ' !important}'
    + '#channel-chat-messages{background:#f4f7fb !important}'
    + '.channel-sent{background:' + VERDE + ' !important;color:' + NAVY + ' !important}'
    + '.channel-sent span[style*="color:#888"]{color:rgba(7,13,28,.6) !important}'
    + '.channel-received{background:#fff !important;border:1px solid #e5eaf2 !important;box-shadow:0 1px 2px rgba(7,13,28,.06) !important;color:#1f2933 !important}'
    + '.channel-quoted{border-left-color:' + VERDE2 + ' !important;background:rgba(43,232,123,.1) !important}'
    + '.channel-quoted-author{color:' + NAVY3 + ' !important}'
    + '#channel-chat-container a.channel-link{color:#0a7d43 !important}'
    + '#channel-chat-input-area{background:#fff !important;border-top:1px solid #e5eaf2 !important}'
    + '#channel-chat-input{border-radius:999px !important;padding:10px 14px !important;border-color:#d6dde8 !important}'
    + '#channel-chat-input:focus{border-color:' + VERDE + ' !important;box-shadow:0 0 0 3px rgba(43,232,123,.18)}'
    + '#channel-chat-send{background:' + VERDE + ' !important;width:38px !important;height:38px !important;margin-left:6px}'
    + '#channel-chat-send i,#channel-chat-send svg{color:' + NAVY + ' !important;fill:' + NAVY + ' !important}'
    + '#channel-chat-attach i,#channel-chat-attach svg{color:#6b7fa8 !important}'
    + '#channel-chat-attach:hover,#channel-chat-send:hover{background-color:rgba(43,232,123,.15)}'
    + '#channel-chat-send:hover{background:' + VERDE2 + ' !important}'
    + '.lvw-rodape{font:500 11px "DM Sans",system-ui,sans-serif;color:#9aa6bd;text-align:center;padding:6px 0 8px;background:#fff}'
    + '.lvw-rodape a{color:#0a7d43;text-decoration:none;font-weight:700}'
    + '@media (max-width:480px){#channel-chat-container{width:auto !important;border-radius:0 !important}.lvw-dica{right:86px;max-width:200px}}';

  var IC_CHAT = '<svg class="lvw-ic lvw-ic-chat" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.48 3 2 6.92 2 11.75c0 2.47 1.18 4.7 3.08 6.28L4.4 21.2a.6.6 0 0 0 .86.66l3.62-1.86c.99.27 2.04.42 3.12.42 5.52 0 10-3.92 10-8.75S17.52 3 12 3zm-4 9.9a1.15 1.15 0 1 1 0-2.3 1.15 1.15 0 0 1 0 2.3zm4 0a1.15 1.15 0 1 1 0-2.3 1.15 1.15 0 0 1 0 2.3zm4 0a1.15 1.15 0 1 1 0-2.3 1.15 1.15 0 0 1 0 2.3z"/></svg>';
  var IC_X = '<svg class="lvw-ic lvw-ic-x" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 1 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4z"/></svg>';

  function lsGet(k){ try{ return sessionStorage.getItem(k); }catch(e){ return null; } }
  function lsSet(k, v){ try{ sessionStorage.setItem(k, v); }catch(e){} }

  function vestir(){
    var w = document.getElementById("channel-chat-widget");
    if(!w || w.getAttribute("data-lv-tema")) return !!w;
    w.setAttribute("data-lv-tema", "1");
    if(!document.getElementById("lvw-css")){ var st = document.createElement("style"); st.id = "lvw-css"; st.textContent = CSS; document.head.appendChild(st); }
    var bt = document.getElementById("channel-chat-button");
    if(bt){ bt.insertAdjacentHTML("beforeend", IC_CHAT + IC_X); bt.setAttribute("aria-label", "Conversar com a LeadVox"); bt.title = "Conversar com a LeadVox"; }
    var h3 = document.querySelector("#channel-chat-header h3");
    if(h3) h3.innerHTML = '<img src="' + LOGO + '" alt="LeadVox"><small>Online · respondemos rapidinho</small>';
    var inp = document.getElementById("channel-chat-input");
    if(inp) inp.placeholder = "Escreva sua mensagem…";
    var c = document.getElementById("channel-chat-container");
    if(c && !c.querySelector(".lvw-rodape")) c.insertAdjacentHTML("beforeend", '<div class="lvw-rodape">Atendimento por <a href="https://leadvox.com.br" target="_blank" rel="noopener">LeadVox</a></div>');
    /* chamada discreta depois de alguns segundos (uma vez por visita) */
    if(!lsGet("lvw_dica")){
      var d = document.createElement("div");
      d.className = "lvw-dica";
      d.innerHTML = '<b>Precisa de ajuda?</b>Fale com a gente por aqui 😉<button type="button" aria-label="Fechar">×</button>';
      document.body.appendChild(d);
      var fechar = function(){ d.classList.remove("on"); lsSet("lvw_dica", "1"); };
      d.querySelector("button").addEventListener("click", function(e){ e.stopPropagation(); fechar(); });
      d.addEventListener("click", function(){ fechar(); if(bt) bt.click(); });
      if(bt) bt.addEventListener("click", fechar);
      setTimeout(function(){ if(!w.classList.contains("chat-open") && !lsGet("lvw_dica")) d.classList.add("on"); }, 6000);
    }
    return true;
  }
  function esperar(n){ if(vestir() || n <= 0) return; setTimeout(function(){ esperar(n - 1); }, 250); }
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", function(){ esperar(80); }); else esperar(80);
})();
