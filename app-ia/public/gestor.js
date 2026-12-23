// Gestor Auto: tela do app global dentro da nova LeadVox. Entra pela ficha do ZPro (?zpro_token=), sem login.
(() => {
 'use strict';
 const $ = (s) => document.querySelector(s);
 const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 let sessao = '', loja = null, cfg = null, podeEditar = false, filas = [], sujo = false;
 const testes = {}; // resultado do último teste por tipo: {ok, msg}
 const rascunho = { acs: '', tok: '' }; // senha e token digitados: não somem quando a tela redesenha
 const idDaApi = (v) => (String(v || '').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [''])[0].toLowerCase();

 async function api(acao, corpo = {}) {
  const r = await fetch('/api/gestor/' + acao, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(sessao ? { Authorization: 'Bearer ' + sessao } : {}) }, body: JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({ ok: false, erro: 'Sem resposta do servidor.' }));
  if (!r.ok || !d.ok) throw new Error(d.erro || 'Não foi possível concluir.');
  return d;
 }

 const PADRAO = {
  rotina: { qualificou: { on: true }, semResposta: { on: true, prazo: 60, orientacao: '' }, retorno: { on: true, orientacao: '' } },
  avisos: { alertas: { suporte: true, esperando: true, falhaDestino: true, whatsapp: true, estoque: true, semResposta: true }, resumos: { manha: true, noite: true, semana: true }, gerente: '', gerentes: [], dono: '', grupo: '' },
  estoque: { fonte: 'autocerto', autocerto: { usuario: '', unidade: '' }, revendamais: { feedUrl: '' } },
  destino: { modo: 'externa', externo: 'autocerto', filaId: '', filaNome: '', filas: [], midia: 12, interesse: 2 },
  leadvox: { apiId: '' }
 };
 const junta = (a, b) => { const o = Array.isArray(a) ? [...a] : { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? junta(a[k], b[k]) : (b[k] ?? a[k]); return o; };
 const mudou = () => { sujo = true; $('#salvoMsg').textContent = 'Alterações não salvas'; };
 const sw = (id, on, rotulo) => `<button class="sw" role="switch" aria-checked="${on}" aria-label="${esc(rotulo)}" data-sw="${id}"></button>`;
 const nomeDestino = () => cfg.destino.modo === 'interna' ? (cfg.destino.filas.length > 1 ? 'a fila da equipe da vez' : 'a fila do comercial') : 'o ' + (cfg.destino.externo === 'revendamais' ? 'Revenda Mais' : 'AutoCerto');
 const nomeFila = (id) => (filas.find((q) => q.id === id) || cfg.destino.filas.find((q) => q.id === id) || {}).nome || 'Fila ' + id;
 // filas escolhidas: a 1ª também fica em filaId (o motor antigo lê esse campo)
 const acertaFilas = () => { const d = cfg.destino; d.filaId = d.filas[0]?.id || ''; d.filaNome = d.filas[0]?.nome || ''; };
 // config antiga: uma fila só e um gerente só
 const migra = () => {
  const d = cfg.destino, a = cfg.avisos;
  if (!Array.isArray(d.filas)) d.filas = [];
  if (!d.filas.length && d.filaId) d.filas = [{ id: d.filaId, nome: d.filaNome || '' }];
  if (!Array.isArray(a.gerentes)) a.gerentes = [];
  if (!a.gerentes.length && a.gerente) a.gerentes = [{ nome: '', fone: a.gerente, filaId: '' }];
  if (!a.gerentes.length) a.gerentes = [{ nome: '', fone: '', filaId: '' }];
 };
 const PRAZOS = [5, 10, 15, 20, 30, 45, 60, 75, 90];
 const toquesDoPrazo = (p) => p >= 15 ? [Math.round(p / 3), Math.round(p * 2 / 3)] : [Math.max(2, Math.round(p / 2))];
 const tempo = (m) => m < 60 ? m + ' min' : (m % 60 ? Math.floor(m / 60) + 'h' + (m % 60) : (m / 60) + ' h');

 // ── Rotina ──
 function rotina() {
  const r = cfg.rotina, interna = cfg.destino.modo === 'interna', dest = cfg.destino.externo === 'revendamais' ? 'Revenda Mais' : 'AutoCerto';
  const etapa = (n, id, titulo, quando, faz, extra, on) => `<div class="card etapa"><div class="num">${n}</div><div class="corpo">
   <div class="chips" style="margin:0"><b style="font-size:15px">${esc(titulo)}</b><span class="pill">${esc(quando)}</span></div>
   <p style="margin-top:4px;color:var(--texto2)">${esc(faz)}</p>${extra}</div>
   <div class="item" style="flex:0 0 auto"><span class="mut peq">${on ? 'Ligado' : 'Desligado'}</span>${sw(id, on, 'Ligar ou desligar: ' + titulo)}</div></div>`;
  const prazo = PRAZOS.includes(Number(r.semResposta.prazo)) ? Number(r.semResposta.prazo) : 60;
  const toques = r.semResposta.on ? toquesDoPrazo(prazo).map((m) => `<span class="chip on">toque aos ${tempo(m)}</span>`).join('') : '<span class="mut peq">sem toques: só encaminha</span>';
  const opcoesPrazo = PRAZOS.map((m) => `<option value="${m}"${m === prazo ? ' selected' : ''}>${tempo(m)}</option>`).join('');
  $('#aba-rotina').innerHTML = `<p class="mut" style="margin-top:18px;max-width:760px">A IA nativa atende. A rotina entra em cima dos atendimentos dela. As mensagens ao cliente são escritas pela IA, a partir da conversa; a loja só dá a orientação.</p>
  <div class="pilha">
  ${etapa(1, 'rotina.qualificou.on', interna ? 'Qualificou → fila do comercial' : 'Qualificou → ' + dest + ' e concluído', 'Na hora',
   interna ? (cfg.destino.filas.length > 1 ? 'Passa o atendimento para a fila da equipe da vez (' + cfg.destino.filas.map((q) => nomeFila(q.id)).join(' → ') + ' → volta), com uma nota interna com o resumo do lead. Dentro da fila, a LeadVox escolhe o vendedor da vez, e o gerente da equipe e o grupo são avisados.' : 'Passa o atendimento para a fila do comercial, com uma nota interna com o resumo do lead. A distribuição da LeadVox escolhe o vendedor da vez, e o gerente e o grupo são avisados.')
    : 'Envia o lead com o veículo para o ' + dest + ', cria a nota interna e marca o atendimento como concluído. Nada fica parado no pendente.',
   `<div class="nota">Nota interna: ${interna ? 'Lead qualificado · resumo do lead' : 'Lead enviado para o ' + esc(dest)}</div>`, r.qualificou.on)}
  ${etapa(2, 'rotina.semResposta.on', 'Cliente não respondeu a IA', 'segue aos ' + tempo(prazo),
   'O lead nunca fica parado com a IA. Se o cliente não responder no prazo, ele segue para ' + nomeDestino() + ' como não qualificado, com nota interna' + (interna ? '.' : ', e o atendimento é concluído.') + ' Antes disso, a IA manda os toques retomando a conversa (o botão liga ou desliga só os toques).',
   `<div class="chips"><label for="prazo" style="margin:0">Prazo para seguir</label><select id="prazo" data-campo="rotina.semResposta.prazo" style="width:auto">${opcoesPrazo}</select>${toques}</div>
    <label for="o-sem">Orientação para a IA nos toques</label><textarea id="o-sem" rows="2" data-campo="rotina.semResposta.orientacao" placeholder="Ex.: retome o carro que o cliente olhou, ofereça fotos ou simulação, sem pressionar.">${esc(r.semResposta.orientacao)}</textarea>`, r.semResposta.on)}
  ${etapa(3, 'rotina.retorno.on', 'Retorno no dia seguinte', 'Antes de 24 h',
   'A IA pergunta se o vendedor resolveu as dúvidas. Se o cliente precisar de suporte, o atendimento volta para o time comercial' + (interna ? '.' : ' e o lead é reenviado ao ' + dest + '.'),
   `<label for="o-ret">Orientação para a IA</label><textarea id="o-ret" rows="2" data-campo="rotina.retorno.orientacao" placeholder="Ex.: pergunte de forma leve se o vendedor tirou todas as dúvidas; se não, diga que já vai chamar alguém.">${esc(r.retorno.orientacao)}</textarea>`, r.retorno.on)}
  </div>`;
 }

 // ── Avisos e Sentinela ──
 const ALERTAS = [['suporte', 'Cliente pediu suporte no retorno do dia seguinte', 'Gerente e grupo, com o nome do cliente e do vendedor'],
  ['esperando', 'Lead esperando vendedor', 'Na fila do comercial há mais de 15 min, sem ninguém assumir'],
  ['falhaDestino', 'Lead não chegou ao destino', 'Ex.: AutoCerto recusou o login. O atendimento fica aberto'],
  ['whatsapp', 'WhatsApp da loja desconectado', 'A IA não consegue mandar mensagens até reconectar'],
  ['estoque', 'IA sem conseguir consultar o estoque', 'A ferramenta de estoque falhou seguidas vezes'],
  ['semResposta', 'Cliente sem nenhuma resposta', 'Mandou mensagem e ninguém, nem a IA, respondeu']];
 const RESUMOS = [['manha', 'Resumo da manhã', 'Dia anterior inteiro + como está agora · 8h'], ['noite', 'Resumo do fim do dia', 'O dia de hoje · 19h'], ['semana', 'Resumo da semana', 'Só para o dono · segunda, 8h']];
 const PREVIAS = {
  dono: ['Resumo completo, como o do LeadVox Gestor.', '📊 *Resumo de hoje · ' + '{loja}' + '*\n\n📥 *Leads do dia: 23* (17 clientes novos)\n🤝 Passados para a equipe: *11* (4 porque não responderam ao follow-up)\n🚗 Enviados ao destino: *13* (9 qualificados · 4 sem resposta)\n\n👤 *Por vendedor*\n   • Diego: *4*\n   • Renata: *3*\n   • Na fila, sem vendedor: *2*\n\n🔎 *Agora (19h)*\n   • Com a IA, sem ninguém da equipe: *3*\n   • Em follow-up: *6*\n   • ⚠️ Clientes sem nenhuma resposta: *1*\n\n💬 Retorno do dia seguinte: 7 satisfeitos · 2 pediram suporte\n🔁 Follow-ups enviados: 18\n\n_Resumo automático do Gestor Auto._'],
  gerente: ['Pendências para agir agora, mais o resumo do dia.', '⚡ *Pendências agora*\n\n• João (Onix 2020) está esperando vendedor há 18 min\n• Juliana (Corolla 2022) pediu suporte no retorno de hoje. Atendida por Renata, voltou para o Comercial\n• O lead do Carlos não chegou ao AutoCerto: login recusado\n\nHoje até agora: 23 leads · 9 qualificados · 6 em follow-up'],
  grupo: ['Curto, um aviso por lead, para a equipe acompanhar.', '🚗 *Novo lead* · Marcos · Onix LT 2021 → *Diego*\n\n⏳ *Sem vendedor* · João · Onix 2020 · há 15 min\n\n🔁 *Voltou* · Juliana · Corolla 2022 pediu suporte → *Renata*']
 };
 let publico = 'dono';
 function avisos() {
  const a = cfg.avisos, lista = (itens, grupo) => itens.map(([k, t, d]) => `<div class="item"><div><div>${esc(t)}</div><div class="mut mini">${esc(d)}</div></div>${sw('avisos.' + grupo + '.' + k, a[grupo][k], t)}</div>`).join('');
  const [desc, txt] = PREVIAS[publico];
  $('#aba-avisos').innerHTML = `<div class="linha" style="margin-top:18px">
   <div class="pilha" style="margin:0"><div class="card"><h2>Sentinela</h2><p class="mut" style="margin-top:4px">Só monitora e avisa. Os números saem do sistema; a IA só escreve o texto.</p><div class="pilha">${lista(ALERTAS, 'alertas')}</div></div>
   <div class="card"><h2>Resumos</h2><div class="pilha">${lista(RESUMOS, 'resumos')}</div></div></div>
   <div class="card"><h2>Como cada um recebe</h2><div class="chips">${[['dono', 'Dono'], ['gerente', 'Gerente'], ['grupo', 'Grupo da loja']].map(([k, l]) => `<button class="chip${k === publico ? ' on' : ''}" data-publico="${k}">${l}</button>`).join('')}</div>
   <p class="mut peq" style="margin-top:10px">${esc(desc)} Exemplo:</p><div class="zap">${esc(txt.replace('{loja}', loja.empresa || 'sua loja'))}</div></div></div>`;
 }

 // passo 2, distribuição interna: uma ou mais filas (equipes) em rodízio
 function filasRodizio() {
  const sel = cfg.destino.filas, lista = filas.length ? filas : sel.map((q) => ({ id: q.id, nome: q.nome || 'Fila ' + q.id }));
  const ordem = sel.map((q, i) => `<span class="pill">${i + 1}. ${esc(nomeFila(q.id))}</span>`).join('');
  return `<label style="margin-top:14px">Filas do comercial (equipes)</label>
   <div class="chips">${lista.length ? lista.map((q) => `<button class="chip${sel.some((x) => x.id === q.id) ? ' on' : ''}" data-fila="${esc(q.id)}" aria-pressed="${sel.some((x) => x.id === q.id)}">${esc(q.nome)}</button>`).join('') : '<span class="mut peq">Conecte a LeadVox no passo 5 para listar as filas.</span>'}</div>
   ${sel.length > 1 ? `<div class="caixa" style="margin-top:12px"><b>Rodízio entre as equipes</b><div class="chips">${ordem}<span class="mut peq">→ volta para a 1ª</span></div>
    <p class="mut peq" style="margin-top:8px">Cada lead novo vai para a fila seguinte, na ordem em que você marcou. Dentro da fila, a LeadVox escolhe o vendedor da vez. Cliente que volta cai na mesma equipe.</p></div>`
    : `<p class="mut peq" style="margin-top:10px">${sel.length ? 'Todo lead vai para essa fila. ' : ''}Marque mais de uma fila para alternar os leads entre as equipes. Quem escolhe o vendedor da vez é a distribuição da própria fila na LeadVox.</p>`}`;
 }
 // passo 3: um gerente por equipe (ou um para todas)
 function gerentesHtml() {
  const g = cfg.avisos.gerentes, opFila = (atual) => '<option value="">Todas as equipes</option>' + (cfg.destino.modo === 'interna' ? cfg.destino.filas : []).map((q) => `<option value="${esc(q.id)}"${q.id === atual ? ' selected' : ''}>${esc(nomeFila(q.id))}</option>`).join('');
  return `<div class="caixa" style="margin-top:12px"><b>Gerentes</b><p class="mut peq">Pendências na hora e resumo do dia. Cada gerente recebe os avisos da equipe dele; "Todas as equipes" recebe tudo.</p>
   ${g.map((x, i) => `<div class="grade" style="gap:10px;margin-top:10px;align-items:end">
    <div><label for="gn${i}">Nome</label><input id="gn${i}" data-ger="${i}" data-gcampo="nome" value="${esc(x.nome)}" placeholder="Ex.: Natália"></div>
    <div><label for="gf${i}">WhatsApp</label><input id="gf${i}" data-ger="${i}" data-gcampo="fone" value="${esc(x.fone)}" inputmode="tel" placeholder="(21) 9 ____-____"></div>
    <div><label for="gq${i}">Equipe</label><div style="display:flex;gap:8px"><select id="gq${i}" data-ger="${i}" data-gcampo="filaId" style="flex:1">${opFila(x.filaId)}</select>${g.length > 1 ? `<button class="bt" data-tirager="${i}" aria-label="Remover gerente">Remover</button>` : ''}</div></div></div>`).join('')}
   ${g.length < 10 ? '<div class="chips"><button class="bt" data-maisger="1">+ Adicionar gerente</button></div>' : ''}</div>`;
 }

 // ── Configurar ──
 function config() {
  const e = cfg.estoque, d = cfg.destino, a = cfg.avisos, interna = d.modo === 'interna', salvos = new Set(loja.salvos || []);
  const st = (k) => testes[k] ? `<span class="pill ${testes[k].ok ? 'ok' : 'ruim'}">${esc(testes[k].msg)}</span>` : '';
  const chip = (grupo, val, rot, atual, off) => `<button class="chip${val === atual ? ' on' : ''}" data-escolha="${grupo}" data-valor="${val}"${off ? ' disabled' : ''}>${rot}</button>`;
  const opcoesFila = filas.length ? filas.map((q) => `<option value="${esc(q.id)}"${q.id === d.filaId ? ' selected' : ''}>${esc(q.nome)}</option>`).join('')
   : (d.filaId ? `<option value="${esc(d.filaId)}" selected>${esc(d.filaNome || 'Fila ' + d.filaId)}</option>` : '<option value="">Conecte a LeadVox no passo 5 para listar as filas</option>');
  const url = (nome, det, v) => `<div class="caixa item" style="padding:10px 12px"><div><b>${nome}</b><div class="mut mini">${det}</div><code>${esc(v)}</code></div><button class="bt" data-copiar="${esc(v)}">Copiar</button></div>`;
  $('#aba-config').innerHTML = `<p class="mut" style="margin-top:18px">A própria loja preenche. Nada para editar no N8N.</p><div class="pilha">
  <div class="card"><h2>1. Estoque</h2><div class="chips">${chip('estoque.fonte', 'autocerto', 'AutoCerto', e.fonte)}${chip('estoque.fonte', 'revendamais', 'Revenda Mais', e.fonte)}${chip('estoque.fonte', 'leadvox', 'Estoque LeadVox', e.fonte)}</div>
   ${e.fonte === 'autocerto' ? `<div class="grade"><div><label for="acu">Login do AutoCerto</label><input id="acu" data-campo="estoque.autocerto.usuario" value="${esc(e.autocerto.usuario)}" placeholder="usuario@autocerto.com" autocomplete="off"></div>
    <div><label for="acs">Senha</label><input id="acs" type="password" value="${esc(rascunho.acs)}" data-rascunho="acs" placeholder="${salvos.has('autocertoSenha') ? 'Senha salva · digite para trocar' : '••••••••'}" autocomplete="new-password"></div>
    <div><label for="acun">Código da unidade</label><input id="acun" data-campo="estoque.autocerto.unidade" value="${esc(e.autocerto.unidade)}" inputmode="numeric" placeholder="337"></div></div>
    <div class="chips"><button class="bt pri" data-testar="autocerto">Testar e salvar</button>${st('autocerto') || (salvos.has('autocertoSenha') ? '<span class="pill ok">Senha salva</span>' : '')}</div>` : ''}
   ${e.fonte === 'revendamais' ? `<label for="rmf">Link do feed do Revenda Mais</label><input id="rmf" data-campo="estoque.revendamais.feedUrl" value="${esc(e.revendamais.feedUrl)}" placeholder="https://…/feed.json"><div class="chips"><button class="bt pri" data-testar="revendamais">Testar</button>${st('revendamais')}</div>` : ''}
   ${e.fonte === 'leadvox' ? '<p style="margin-top:12px;color:var(--texto2)">Usa o estoque cadastrado na própria LeadVox.</p>' : ''}</div>
  <div class="card"><h2>2. Para onde vai o lead qualificado</h2><div class="opcoes">
   <button class="opt${interna ? ' on' : ''}" data-escolha="destino.modo" data-valor="interna"><b>Distribuição interna</b><span class="mut peq">Fica na LeadVox: vai para a fila do comercial e para o vendedor da vez.</span></button>
   <button class="opt${interna ? '' : ' on'}" data-escolha="destino.modo" data-valor="externa"><b>Ambiente externo</b><span class="mut peq">Vai para o CRM da loja, com nota interna, e o atendimento é concluído.</span></button></div>
   ${interna ? '' : `<div class="chips">${chip('destino.externo', 'autocerto', 'AutoCerto', d.externo)}${chip('destino.externo', 'revendamais', 'Revenda Mais', d.externo)}${chip('x', 'x', 'Outro CRM (em breve)', '', true)}</div>
    <p class="mut peq" style="margin-top:10px">Com estoque e lead no AutoCerto, usa o mesmo login do passo 1.</p>`}
   ${interna ? filasRodizio() : `<div style="max-width:380px"><label for="fila">Fila do comercial (para onde volta quem pede suporte)</label><select id="fila" data-campo="destino.filaId">${opcoesFila}</select></div>`}</div>
  <div class="card"><h2>3. Quem recebe os avisos</h2>${gerentesHtml()}<div class="grade" style="gap:12px;margin-top:12px">
   <div class="caixa"><b>Dono</b><p class="mut peq">Resumo completo do dia e da semana.</p><label for="dono">WhatsApp</label><input id="dono" data-campo="avisos.dono" value="${esc(a.dono)}" inputmode="tel" placeholder="(21) 9 ____-____"></div>
   <div class="caixa"><b>Grupo da loja</b><p class="mut peq">Curto: para quem foi cada lead e quem ficou sem vendedor.</p><label for="grp">ID do grupo do WhatsApp</label><input id="grp" data-campo="avisos.grupo" value="${esc(a.grupo)}" placeholder="1203…@g.us"></div></div>
   <p class="mut peq" style="margin-top:12px">Os avisos saem pelo número de avisos da LeadVox, não pelo número de atendimento da loja.</p></div>
  <div class="card"><h2>4. Ferramentas da IA nativa</h2><p class="mut peq" style="margin-top:4px">Cole em Agentes de IA › Ferramentas, para a IA consultar o estoque e enviar o lead para ${esc(nomeDestino())}.</p>
   <div class="pilha">${url('Consultar estoque e fotos', 'Fonte do passo 1', loja.enderecos.estoque)}${url('Enviar lead', 'Destino do passo 2', loja.enderecos.lead)}</div></div>
  <div class="card"><h2>5. Conexão com a LeadVox</h2><p class="mut peq" style="margin-top:4px">É por aqui que o Gestor Auto cria a nota, conclui o atendimento e manda os follow-ups. Feito uma vez, na implantação.</p>
   <div class="grade"><div><label for="api">ID da API ou endereço da API (Configurações › API)</label><input id="api" data-campo="leadvox.apiId" value="${esc(cfg.leadvox.apiId)}" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autocomplete="off"></div>
   <div><label for="tok">Token da API</label><input id="tok" type="password" value="${esc(rascunho.tok)}" data-rascunho="tok" placeholder="${salvos.has('leadvoxToken') ? 'Token salvo · cole para trocar' : 'Cole o token'}" autocomplete="new-password"></div></div>
   <div class="chips"><button class="bt pri" data-testar="leadvox">Testar e salvar</button>${st('leadvox') || (salvos.has('leadvoxToken') ? '<span class="pill ok">Token salvo</span>' : '')}</div>
   <div class="pilha">${url('Webhook de eventos', 'Cole em Configurações › Integrações › Webhooks, com "Webhook mensagens" ligado', loja.enderecos.eventos)}</div></div>
  </div>`;
 }

 const render = () => { rotina(); avisos(); config(); document.body.classList.toggle('ro', !podeEditar); document.querySelectorAll('#app input,#app select,#app textarea').forEach((x) => { x.disabled = !podeEditar; }); };
 const pega = (caminho) => caminho.split('.').reduce((o, k) => o[k], cfg);
 const poe = (caminho, v) => { const ks = caminho.split('.'), u = ks.pop(); ks.reduce((o, k) => o[k], cfg)[u] = v; };

 document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.aba) {
   document.querySelectorAll('.aba').forEach((x) => x.classList.toggle('on', x === b));
   ['rotina', 'avisos', 'config'].forEach((k) => { $('#aba-' + k).hidden = k !== b.dataset.aba; });
   return;
  }
  if (b.dataset.publico) { publico = b.dataset.publico; avisos(); return; }
  if (b.dataset.copiar) { try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = 'Copiado'; } catch { b.textContent = 'Selecione e copie'; } return; }
  if (!podeEditar) return;
  if (b.dataset.sw) { poe(b.dataset.sw, !pega(b.dataset.sw)); mudou(); render(); return; }
  if (b.dataset.escolha && b.dataset.escolha !== 'x') { poe(b.dataset.escolha, b.dataset.valor); mudou(); render(); return; }
  if (b.dataset.fila) {
   const d = cfg.destino, id = b.dataset.fila, i = d.filas.findIndex((q) => q.id === id);
   if (i >= 0) d.filas.splice(i, 1); else d.filas.push({ id, nome: nomeFila(id) });
   acertaFilas(); cfg.avisos.gerentes.forEach((g) => { if (g.filaId && !d.filas.some((q) => q.id === g.filaId)) g.filaId = ''; });
   mudou(); render(); return;
  }
  if (b.dataset.maisger) { cfg.avisos.gerentes.push({ nome: '', fone: '', filaId: '' }); mudou(); render(); return; }
  if (b.dataset.tirager) { cfg.avisos.gerentes.splice(Number(b.dataset.tirager), 1); mudou(); render(); return; }
  if (b.dataset.testar) return testar(b.dataset.testar, b);
  if (b.id === 'salvar') return salvar();
 });
 document.addEventListener('input', (ev) => {
  if (ev.target.dataset?.rascunho) { rascunho[ev.target.dataset.rascunho] = ev.target.value; return; }
  if (ev.target.dataset?.ger !== undefined && podeEditar) { const g = cfg.avisos.gerentes[Number(ev.target.dataset.ger)]; if (g) { g[ev.target.dataset.gcampo] = ev.target.value; cfg.avisos.gerente = cfg.avisos.gerentes.find((x) => x.fone)?.fone || ''; mudou(); } return; }
  const c = ev.target.dataset?.campo; if (!c || !podeEditar) return;
  // ID da API: aceita o endereço inteiro colado e fica só com o código
  if (c === 'leadvox.apiId' && idDaApi(ev.target.value) && ev.target.value.trim() !== idDaApi(ev.target.value)) ev.target.value = idDaApi(ev.target.value);
  poe(c, ev.target.value);
  if (c === 'rotina.semResposta.prazo') { poe(c, Number(ev.target.value)); mudou(); rotina(); return; }
  if (c === 'destino.filaId') { const q = filas.find((f) => f.id === ev.target.value); cfg.destino.filaNome = q ? q.nome : ''; cfg.destino.filas = ev.target.value ? [{ id: ev.target.value, nome: cfg.destino.filaNome }] : []; }
  mudou();
 });

 async function testar(tipo, botao) {
  botao.disabled = true; botao.textContent = 'Testando…';
  try {
   const corpo = { tipo, chave: loja.chave };
   if (tipo === 'autocerto') Object.assign(corpo, { usuario: cfg.estoque.autocerto.usuario, senha: rascunho.acs, unidade: cfg.estoque.autocerto.unidade });
   if (tipo === 'revendamais') corpo.feedUrl = cfg.estoque.revendamais.feedUrl;
   if (tipo === 'leadvox') { cfg.leadvox.apiId = idDaApi(cfg.leadvox.apiId) || cfg.leadvox.apiId; Object.assign(corpo, { apiId: cfg.leadvox.apiId, token: rascunho.tok }); }
   const d = await api('testar', corpo);
   testes[tipo] = { ok: true, msg: d.mensagem };
   if (d.filas) filas = d.filas;
   if (tipo === 'autocerto') rascunho.acs = ''; if (tipo === 'leadvox') rascunho.tok = '';
   if (tipo !== 'revendamais') loja.salvos = [...new Set([...(loja.salvos || []), tipo === 'autocerto' ? 'autocertoSenha' : 'leadvoxToken'])];
   await salvar(true);
  } catch (e) { testes[tipo] = { ok: false, msg: e.message }; }
  render();
 }
 async function salvar(silencioso) {
  const b = $('#salvar'); b.disabled = true;
  try { const d = await api('salvar', { config: cfg }); loja = { ...loja, ...d.loja }; sujo = false; $('#salvoMsg').textContent = 'Salvo'; if (!silencioso) render(); }
  catch (e) { $('#salvoMsg').textContent = e.message; }
  b.disabled = false;
 }
 window.addEventListener('beforeunload', (e) => { if (sujo) { e.preventDefault(); e.returnValue = ''; } });

 // ── modo claro / escuro ──
 const SOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
 const LUA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
 const aplicaTema = (t, guardar) => {
  document.documentElement.dataset.tema = t;
  $('#tema').innerHTML = t === 'claro' ? LUA : SOL;
  if (guardar) try { localStorage.setItem('gestor-tema', t); } catch {}
 };
 aplicaTema(document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');
 $('#tema').addEventListener('click', () => aplicaTema(document.documentElement.dataset.tema === 'claro' ? 'escuro' : 'claro', true));
 // se um dia a LeadVox avisar o tema por mensagem, a tela acompanha
 window.addEventListener('message', (ev) => {
  if (!/^https:\/\/crm\.leadvox\.com\.br$/.test(ev.origin)) return;
  const t = String(ev.data?.theme ?? ev.data?.tema ?? '').toLowerCase();
  if (['light', 'claro'].includes(t)) aplicaTema('claro', true); else if (['dark', 'escuro'].includes(t)) aplicaTema('escuro', true);
 });

 async function iniciar() {
  const q = new URLSearchParams(location.search), ficha = q.get('zpro_token') || q.get('ficha');
  try {
   let d;
   if (ficha) { d = await api('entrar', { ficha }); sessao = d.sessao; try { sessionStorage.setItem('gestor', sessao); } catch {} history.replaceState(null, '', location.pathname); }
   else { try { sessao = sessionStorage.getItem('gestor') || ''; } catch {} if (!sessao) throw new Error('Abra o Gestor Auto pelo menu da LeadVox.'); d = await api('carregar'); }
   loja = d.loja; podeEditar = !!d.pessoa?.podeEditar; cfg = junta(PADRAO, loja.config || {}); migra();
   $('#status').textContent = loja.empresa || 'Loja conectada'; $('#status').className = 'pill ok';
   $('#leitura').hidden = podeEditar; $('#app').hidden = false; render();
   // lista as filas da loja com o token já salvo (para marcar as equipes do rodízio)
   if (podeEditar && cfg.leadvox.apiId && (loja.salvos || []).includes('leadvoxToken')) {
    try { const f = await api('testar', { tipo: 'leadvox', chave: loja.chave, apiId: cfg.leadvox.apiId }); if (f.filas) { filas = f.filas; cfg.destino.filas.forEach((q) => { const n = filas.find((x) => x.id === q.id); if (n) q.nome = n.nome; }); config(); render(); } } catch {}
   }
  } catch (e) { $('#status').textContent = 'Sem acesso'; $('#erroGeral').textContent = e.message; $('#erroGeral').hidden = false; }
 }
 iniciar();
})();
