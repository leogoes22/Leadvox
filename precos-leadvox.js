/* ═══════════════════════════════════════════════════════════
   LEADVOX · TABELA DE PREÇOS CENTRAL
   Única fonte de preço do site. Altere aqui e vale para a home e para
   todas as páginas de segmento (<div data-lv-precos></div>).

   Regra comercial (desde 30/11/2026, sistema novo = nova LeadVox):
   - Três planos prontos, iguais aos de https://crm.leadvox.com.br/precos.
     O botão "Assinar" leva direto ao cadastro do plano (signup?plano=N).
   - A IA SDR da LeadVox é vendida à parte: proposta pelo WhatsApp.
   - Serviços (implementação, site, tráfego…) são apresentados na reunião.
   Ao mudar preço ou recurso na nova LeadVox, mude aqui também.
   ═══════════════════════════════════════════════════════════ */
(function(){
  var CRM = "https://crm.leadvox.com.br";
  var P = window.LV_PRECOS = {
    crm: CRM,
    login: CRM + "/login",
    ajuda: "https://ajuda.leadvox.com.br",
    whats: "5521987696628",
    garantiaDias: 30,
    planos: [
      { id: 1, nome: "LeadVox Basic", preco: 197.00, usuarios: 5, conexoes: 1,
        resumo: "Atendimento organizado no WhatsApp para equipes pequenas.",
        itens: ["Galeria", "Mensagens rápidas", "ChatFlow (chatbot)", "Agendamentos", "Aniversários", "Avaliações (NPS)", "Relatórios", "Instagram e Messenger"] },
      { id: 2, nome: "LeadVox Pro", preco: 347.00, usuarios: 20, conexoes: 3, destaque: "Mais popular",
        resumo: "CRM completo com funil, campanhas e agentes de IA.",
        itens: ["Tudo do Basic", "Campanhas", "Agentes de IA", "Créditos de IA", "Funil e Kanban", "Tarefas", "Agenda", "Formulários"] },
      { id: 3, nome: "LeadVox Business", preco: 597.00, usuarios: 50, conexoes: 10,
        bonus: "Ganhe 1 recarga IA Start na contratação",
        resumo: "Para operações grandes, com integrações e telefonia.",
        itens: ["Tudo do Pro", "Comunicados", "Integrações de IA", "Histórico dos agentes de IA", "Relacionamento", "Agendamento público", "Catálogo de produtos", "Cobranças (pagamentos)", "Comentários das redes sociais", "Protocolos", "Registro de chamadas, WaVoIP e WebPhone (SIP)", "API externa", "Google Calendar, WooCommerce e Nuvemshop", "Aplicativos personalizados"] }
    ],
    /* Créditos de IA (Super Admin → IA da plataforma → pacotes): usados pelos Agentes de IA dos planos Pro e Business */
    pacotesIA: [
      { nome: "IA Start", preco: 197.00, credito: 220.00, uso: "aproximadamente 1.000 atendimentos/mês" },
      { nome: "IA Plus",  preco: 497.00, credito: 600.00, uso: "aproximadamente 3.000 atendimentos/mês" },
      { nome: "IA Max",   preco: 997.00, credito: 1200.00, uso: "aproximadamente 6.000 atendimentos/mês" }
    ],
    ia: {
      nome: "IA SDR LeadVox personalizada",
      desc: "Prefere que a gente monte tudo? Nossa equipe cria um agente de IA com o jeito da sua empresa: atende, qualifica, mostra o estoque, agenda e passa o cliente pronto para o vendedor, 24h no seu WhatsApp."
    },
    /* Serviços: valores apresentados na reunião */
    adicionais: [
      { k:"impl",    nome:"Implementação do CRM",    desc:"Configuração completa da plataforma feita pela nossa equipe" },
      { k:"estoque", nome:"Integrador de estoque",    desc:"Cadastro de veículos para quem não usa RevendaMais ou AutoCerto" },
      { k:"site",    nome:"Site completo",            desc:"Integrado ao estoque ou à sua agenda" },
      { k:"trafego", nome:"Gestão de tráfego pago",   desc:"Campanhas no Meta e no Google" },
      { k:"social",  nome:"Social media",             desc:"Criação de conteúdo com visitas mensais" },
      { k:"api",     nome:"API Oficial do WhatsApp",  desc:"Configuração e verificação" },
      { k:"bm",      nome:"Business Manager",         desc:"Criação e configuração da conta de anúncios" },
      { k:"rastreio", nome:"Rastreamento de anúncios", desc:"Mostra qual anúncio e campanha trouxe cada conversa do WhatsApp e devolve as vendas à Meta" },
      { k:"outras",  nome:"Outras integrações",       desc:"Outro canal ou sistema que você precise conectar" }
    ]
  };
  P.menor = Math.min.apply(null, P.planos.map(function(p){ return p.preco; }));

  function brl(v){ return v.toLocaleString("pt-BR", { style:"currency", currency:"BRL" }); }
  P.brl = brl;
  P.assinar = function(id){ return CRM + "/signup?plano=" + id; };
  function esc(t){ return String(t).replace(/[&<>"]/g, function(c){ return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]; }); }

  /* Bloco de planos: <div data-lv-precos [data-home] [data-msg="…"]></div> */
  var CSS = ''
    + '.lvp{max-width:1120px;margin:0 auto}'
    + '.lvp-h{text-align:center;margin-bottom:36px}'
    + '.lvp-h p{color:var(--muted,#6b7fa8);max-width:620px;margin:12px auto 0;line-height:1.6}'
    + '.lvp-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch}'
    + '.lvp-card{position:relative;display:flex;flex-direction:column;background:var(--card,rgba(255,255,255,.03));border:1px solid var(--border,rgba(255,255,255,.07));border-radius:14px;padding:24px;text-align:left}'
    + '.lvp-card.dest{border-color:var(--green,#2be87b);background:var(--gdim,rgba(43,232,123,.08))}'
    + '.lvp-selo{position:absolute;top:-11px;left:24px;background:var(--green,#2be87b);color:#04140b;font-size:.72rem;font-weight:800;letter-spacing:.04em;text-transform:uppercase;padding:4px 10px;border-radius:999px}'
    + '.lvp-card .k{font-size:.74rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#6b7fa8)}'
    + '.lvp-card.dest .k{color:var(--green,#2be87b)}'
    + '.lvp-card h3{font-size:1.15rem;margin:6px 0 4px}'
    + '.lvp-card .v{font-size:2rem;font-weight:800;margin:8px 0 2px}'
    + '.lvp-card .v small{font-size:.85rem;font-weight:500;color:var(--muted,#6b7fa8)}'
    + '.lvp-card .de{font-size:.9rem;color:var(--muted,#6b7fa8);line-height:1.5}'
    + '.lvp-cap{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0 4px}'
    + '.lvp-cap span{font-size:.8rem;font-weight:600;padding:5px 10px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,.12))}'
    + '.lvp-card ul{list-style:none;padding:0;margin:12px 0 18px;font-size:.9rem;line-height:1.45;flex:1}'
    + '.lvp-card li{padding:5px 0 5px 22px;position:relative;border-top:1px solid var(--border,rgba(255,255,255,.06))}'
    + '.lvp-card li:before{content:"✓";position:absolute;left:2px;color:var(--green,#2be87b);font-weight:800}'
    + '.lvp-card .lvp-go{display:block;text-align:center;margin-top:auto}'
    + '.lvp-ia{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:20px;align-items:center;margin-top:16px}'
    + '.lvp-ia .v{margin:4px 0}'
    + '.lvp-add{margin-top:16px}'
    + '.lvp-pac{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}'
    + '.lvp-pac div{border:1px solid var(--border,rgba(255,255,255,.12));border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:2px}'
    + '.lvp-pac .pv{font-size:1.3rem;font-weight:800;color:var(--green,#2be87b)}'
    + '.lvp-pac small{font-size:.8rem;color:var(--muted,#6b7fa8);line-height:1.4}'
    + '.lvp-teste{font-size:.8rem;font-weight:700;color:var(--green,#2be87b);margin:6px 0 0}'
    + '.lvp-add p{font-size:.9rem;color:var(--muted,#6b7fa8);margin:6px 0 12px;line-height:1.5}'
    + '.lvp-chips{display:flex;flex-wrap:wrap;gap:8px}'
    + '.lvp-chips span{font-size:.82rem;padding:6px 12px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,.12))}'
    + '.lvp-out{display:inline-block;text-align:center;padding:13px 28px;border-radius:9px;border:1px solid var(--border,rgba(255,255,255,.18));color:var(--text,#e6edf8);text-decoration:none;font-weight:600}'
    + '.lvp-out:hover{border-color:var(--green,#2be87b);color:var(--green,#2be87b)}'
    + '.lvp-obs{text-align:center;font-size:.85rem;color:var(--muted,#6b7fa8);margin-top:18px;line-height:1.6}'
    + '.lvp-obs a{color:inherit}'
    + '@media(max-width:900px){.lvp-grid{grid-template-columns:1fr}.lvp-ia{grid-template-columns:1fr}.lvp-pac{grid-template-columns:1fr}.lvp-card .v{font-size:1.7rem}}';

  function render(el){
    if(!document.getElementById("lvp-css")){
      var st = document.createElement("style"); st.id = "lvp-css"; st.textContent = CSS; document.head.appendChild(st);
    }
    var home = el.hasAttribute("data-home");
    var msg = el.getAttribute("data-msg") || "Olá! Vi os planos no site da LeadVox e quero uma proposta da IA SDR.";
    var wa = "https://wa.me/" + (el.getAttribute("data-whats") || P.whats) + "?text=" + encodeURIComponent(msg);
    var cards = P.planos.map(function(p){
      return '<div class="lvp-card' + (p.destaque ? ' dest' : '') + '">'
        + (p.destaque ? '<span class="lvp-selo">' + esc(p.destaque) + '</span>' : '')
        + '<div class="k">Plano</div><h3>' + esc(p.nome) + '</h3>'
        + '<div class="v">' + brl(p.preco) + '<small>/mês</small></div>'
        + '<div class="lvp-teste">🛡️ Garantia de ' + P.garantiaDias + ' dias ou seu dinheiro de volta</div>'
        + (p.bonus ? '<div class="lvp-teste">🎁 ' + esc(p.bonus) + '</div>' : '')
        + '<div class="de">' + esc(p.resumo) + '</div>'
        + '<div class="lvp-cap"><span>👥 ' + p.usuarios + ' usuários</span><span>📱 ' + p.conexoes + (p.conexoes === 1 ? ' conexão' : ' conexões') + '</span></div>'
        + '<ul>' + p.itens.map(function(i){ return '<li>' + esc(i) + '</li>'; }).join("") + '</ul>'
        + '<a class="' + (p.destaque ? 'btn-primary' : 'lvp-out') + ' lvp-go" href="' + P.assinar(p.id) + '" target="_blank" rel="noopener">Assinar o ' + esc(p.nome.replace("LeadVox ", "")) + '</a>'
        + '</div>';
    }).join("");
    el.innerHTML = ''
      + '<div class="lvp">'
      +   (home ? '' : '<div class="lvp-h"><span class="tag">Planos</span><h2>Escolha seu plano<br>e comece hoje</h2>'
      +     '<p>Planos mensais, pré-pagos e sem fidelidade. Você cria a conta, conecta o WhatsApp e começa a atender.</p></div>')
      +   '<div class="lvp-grid">' + cards + '</div>'
      +   '<div class="lvp-card lvp-add"><div class="k">Créditos de IA · para os Agentes de IA do Pro e do Business</div>'
      +     '<p>A IA atende com créditos: você recarrega o pacote que combina com o seu volume e acompanha o saldo no painel. A recarga não é mensalidade: o crédito é gasto conforme o uso e pode durar mais de um mês.</p>'
      +     '<div class="lvp-pac">' + P.pacotesIA.map(function(k){
              return '<div><strong>' + esc(k.nome) + '</strong><span class="pv">' + brl(k.preco) + '</span>'
                + '<small>' + brl(k.credito) + ' em créditos · ' + esc(k.uso) + '</small></div>';
            }).join("") + '</div></div>'
      +   '<div class="lvp-card lvp-ia"><div><div class="k">Opcional · sob medida</div><h3>' + esc(P.ia.nome) + '</h3>'
      +     '<div class="de">' + esc(P.ia.desc) + '</div></div>'
      +     '<div><a class="btn-primary lvp-go" href="' + wa + '" target="_blank" rel="noopener noreferrer">Quero a proposta da IA no WhatsApp</a></div></div>'
      +   '<div class="lvp-card lvp-add"><div class="k">Serviços da nossa equipe</div>'
      +     '<p>Implementação, site, tráfego pago e outros serviços. Os valores são apresentados na conversa com nosso especialista, de acordo com o que a sua operação precisa.</p>'
      +     '<div class="lvp-chips">' + P.adicionais.map(function(a){ return '<span title="' + esc(a.desc) + '">' + esc(a.nome) + '</span>'; }).join("") + '</div></div>'
      +   '<p class="lvp-obs">Pré-pago · sem fidelidade · garantia de ' + P.garantiaDias + ' dias. Já é cliente? <a href="' + P.login + '" target="_blank" rel="noopener">Entrar</a> · Dúvidas? <a href="' + P.ajuda + '" target="_blank" rel="noopener">Central de ajuda</a></p>'
      + '</div>';
  }
  P.render = render;
  function iniciar(){ document.querySelectorAll("[data-lv-precos]").forEach(render); }
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
