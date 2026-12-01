// LeadVox Gestor — resumo do dia mais detalhado para o dono (01/12/2026).
// Painel → Comportamento → Avisos → "Resumo do dia" ganha horários de manhã (6h a 9h).
// De manhã (antes do meio-dia) o resumo é do DIA ANTERIOR inteiro + a foto de agora; à noite continua sendo o de hoje.
// O que o dono recebe:
//  • leads do dia (conversas e clientes novos)          • passados para a equipe (e quantos por falta de resposta ao follow-up)
//  • com a IA agora (follow-up acabou, ninguém assumiu)  • em follow-up (ainda tem toque para mandar)
//  • distribuição por equipe/loja (setor) e por vendedor (rodízio) • clientes sem nenhuma resposta
// Motor (Atendimento · REL Contar): passa a contar vend_<vendedor> (quem recebeu no rodízio) e fim_followup
// (passado porque não respondeu ao follow-up). Resumo do Dia: Montar Resumos novo + nó "Redis Follow-ups" (iag_fu_*)
// e as buscas rel_/uso_ olham o dia certo (ontem de manhã).
// Uso no console/SQL: aplicarResumoGestor({ atend, resumo }) → cópias trocadas (falha se o fluxo mudou ou já foi aplicado).

const MARCA_RG = 'LeadVox Gestor — resumo detalhado';

const TROCAS_REL = {
 'REL Contar': [
  ["  m.push(tr.humano ? 'transferidos' : 'passagens');\n  m.push('setor_' + slug(tr.setor));\n",
   "  m.push(tr.humano ? 'transferidos' : 'passagens');\n  m.push('setor_' + slug(tr.setor));\n" +
   "  // " + MARCA_RG + ": quem recebeu no rodízio e se foi por falta de resposta ao follow-up\n" +
   "  if (tr.humano && tr.vendedor && Number(tr.vendedor.id) > 0 && tr.vendedor.nome) m.push('vend_' + String(tr.vendedor.nome).trim().toLowerCase().replace(/\\s+/g, '-').replace(/[^\\p{L}\\p{N}-]/gu, '').slice(0, 30));\n" +
   "  let __pgR = null; try { __pgR = $('Entrada').first().json.passagem; } catch (e) {}\n" +
   "  if (tr.humano && __pgR && __pgR.deTipo === 'followup_fim') m.push('fim_followup');\n"]
 ]
};

// dia do relatório: de manhã (antes de 12h em Brasília) é ontem; depois, hoje
const DIA_EXPR = "new Date(Date.now() - 3 * 3600000 - (new Date(Date.now() - 3 * 3600000).getUTCHours() < 12 ? 86400000 : 0)).toISOString().slice(0, 10)";

const MONTAR_RESUMOS = `// ═══════════════════════════════════════════════════════════════════════════
// ${MARCA_RG} — roda de hora em hora. Para cada empresa com agente que ligou
// "Resumo do dia" (painel do agente → Avisos) para ESTA hora, monta o resumo para o dono.
// De manhã (antes de 12h) o resumo é do dia anterior inteiro; à noite, de hoje.
// Junta: leads, passados para a equipe, com a IA agora, em follow-up, por equipe/loja e por vendedor.
// Vários agentes da mesma empresa para o mesmo número → UMA mensagem só. Não repete no dia.
// O número que recebe fica com a IA em silêncio.
// ═══════════════════════════════════════════════════════════════════════════
const __v = {};
for (const n of ['Redis Enviados', 'Redis Avisos', 'Redis Relatorio', 'Redis Uso', 'Redis Atividade', 'Redis Follow-ups']) { try { __v[n] = $(n).first().json; } catch (e) {} }
const obj = (n) => __v[n] || {};
const parse = (s) => { try { return typeof s === 'string' ? JSON.parse(s) : (s || null); } catch (e) { return null; } };
const agora = Date.now(), sp = new Date(agora - 3 * 3600e3);
const hora = sp.getUTCHours(), manha = hora < 12;
const hoje = sp.toISOString().slice(0, 10);
const dia = manha ? new Date(sp.getTime() - 864e5).toISOString().slice(0, 10) : hoje;   // dia do relatório
const norm = (v) => { const s = String(v || '').replace(/\\D/g, ''); return (s.startsWith('55') && (s.length === 12 || s.length === 13)) ? '55' + s.slice(2, 4) + s.slice(-8) : s; };
const bonito = (k) => k.replace(/-/g, ' ').replace(/(^|\\s)\\S/g, c => c.toUpperCase());
const enviados = obj('Redis Enviados');

// destinos desta hora
const grupos = {};
for (const v of Object.values(obj('Redis Avisos'))) {
  const a = parse(v); if (!a || !a.conta || !/^55\\d{10,11}$/.test(String(a.whatsapp || '')) || Number(a.hora) !== hora) continue;
  const g = (grupos[a.conta + '|' + a.whatsapp] ||= { conta: a.conta, whatsapp: a.whatsapp, urlEnvio: a.urlEnvio, empresa: a.empresa, agentes: {} });
  g.agentes[String(a.agenteNome || '').toLowerCase()] = a.agenteNome || 'Agente';
  if (!g.urlEnvio) g.urlEnvio = a.urlEnvio;
}
// números do dia, por conta
const rel = {};
for (const [k, val] of Object.entries(obj('Redis Relatorio'))) {
  const m = k.match(/^rel_iag_(.+)_(\\d{4}-\\d{2}-\\d{2})_(.+)$/); if (!m || m[2] !== dia) continue;
  (rel[m[1]] ||= {})[m[3]] = Number(val) || 0;
}
const uso = {};
for (const [k, val] of Object.entries(obj('Redis Uso'))) {
  const m = k.match(/^uso_iag_(.+)_(\\d{4}-\\d{2}-\\d{2})$/); if (!m || m[2] !== dia) continue;
  const u = parse(val); if (u) uso[m[1]] = u;
}
const conv = {};
for (const [k, val] of Object.entries(obj('Redis Atividade'))) {
  const m = k.match(/^atv_iag_(cli|eq|tk)_(([^:]+):.+)$/); if (!m) continue;
  const c = ((conv[m[3]] ||= {})[m[2]] ||= {});
  c[m[1]] = m[1] === 'tk' ? String(val || '') : (Number((parse(val) || {}).ts) || 0);
}
// fichas do follow-up (iag_fu_<conta>:<tel>): foto de AGORA de quem está com a IA
const fu = {};
for (const [k, val] of Object.entries(obj('Redis Follow-ups'))) {
  const m = k.match(/^iag_fu_([^:]+):/); if (!m) continue;
  const f = parse(val); if (!f || f.teste) continue;
  if (agora - (Number(f.ultimaCli) || Number(f.base) || 0) > 7 * 864e5) continue;   // conversa parada há mais de 7 dias não conta
  const c = (fu[m[1]] ||= { followup: 0, comIA: 0 });
  if (f.transferido) continue;
  const toques = Array.isArray(f.toques) ? f.toques.length : 0, feitos = Array.isArray(f.feitos) ? f.feitos.length : 0;
  if (feitos < toques) c.followup++; else c.comIA++;
}
const lista = (r, pre, nomes) => Object.entries(r).filter(([k]) => k.startsWith(pre)).sort((a, b) => b[1] - a[1])
  .map(([k, v]) => '   • ' + ((nomes && nomes[k.slice(pre.length).replace(/-/g, ' ')]) || bonito(k.slice(pre.length))) + ': *' + v + '*');
const envios = [], gravar = [];
for (const g of Object.values(grupos)) {
  const flag = 'iag_resumo_env_' + g.conta + '_' + g.whatsapp + '_' + hoje;
  if (flag in enviados || !/^https:\\/\\/\\S+[?&]token=/.test(g.urlEnvio || '')) continue;
  const r = rel[g.conta] || {}, u = uso[g.conta] || {}, f = fu[g.conta] || { followup: 0, comIA: 0 };
  const n = (k) => r[k] || 0;
  const contatosIA = Object.values(u.contatos || {}).filter(c => !c.teste).length;
  const conversas = n('conversas') || contatosIA;
  const setores = lista(r, 'setor_'), vendedores = lista(r, 'vend_');
  const somaVend = Object.entries(r).filter(([k]) => k.startsWith('vend_')).reduce((s, [, v]) => s + v, 0);
  const agentes = Object.entries(r).filter(([k]) => k.startsWith('ag_')).sort((a, b) => b[1] - a[1]).map(([k, v]) => (g.agentes[k.slice(3).replace(/-/g, ' ')] || bonito(k.slice(3))) + ' ' + v);
  const semResp = Object.values(conv[g.conta] || {}).filter(c => c.cli && !c.eq && agora - c.cli > 10 * 60e3 && agora - c.cli < 24 * 3600e3 && !['closed', 'open'].includes(c.tk)).length;
  const dd = dia.slice(8) + '/' + dia.slice(5, 7);
  const L = ['📊 *Resumo ' + (manha ? 'de ontem' : 'de hoje') + ' · ' + (g.empresa || 'sua empresa') + '* (' + dd + ')', ''];
  if (!conversas && !n('transferidos') && !f.followup && !f.comIA) L.push((manha ? 'Ontem' : 'Hoje') + ' a IA não teve conversas.');
  else {
    L.push('📥 *Leads do dia: ' + conversas + '*' + (n('novos') ? ' (' + n('novos') + ' clientes novos)' : ''));
    L.push('🤝 Passados para a equipe: *' + n('transferidos') + '*' + (n('fim_followup') ? ' (' + n('fim_followup') + ' porque não responderam ao follow-up)' : ''));
    if (setores.length) L.push('', '🏬 *Por equipe / loja*', ...setores);
    if (vendedores.length) {
      L.push('', '👤 *Por vendedor*', ...vendedores);
      if (n('transferidos') > somaVend) L.push('   • Na fila da equipe (sem vendedor definido pela IA): *' + (n('transferidos') - somaVend) + '*');
    }
    L.push('', '🔎 *Agora (' + String(hora).padStart(2, '0') + 'h)*');
    L.push('   • Com a IA, sem ninguém da equipe (últimos 7 dias): *' + f.comIA + '*');
    L.push('   • Em follow-up: *' + f.followup + '*');
    if (semResp) L.push('   • ⚠️ Clientes sem nenhuma resposta: *' + semResp + '*');
    if (n('passagens')) L.push('', '🔀 Passados entre agentes: ' + n('passagens'));
    if (agentes.length > 1) L.push('🤖 Por agente: ' + agentes.join(' · '));
    if (n('followups') || n('retomadas')) L.push('🔁 Follow-ups enviados: ' + n('followups') + (n('retomadas') ? ' · recontatos: ' + n('retomadas') : ''));
    if (n('pedidos')) L.push('📦 Pedidos / orçamentos fechados: ' + n('pedidos'));
    if (u.robos) L.push('🛡️ Contatos pausados por parecer robô: ' + u.robos);
  }
  L.push('', '_Resumo automático do LeadVox Gestor._');
  envios.push({ conta: g.conta, urlEnvio: g.urlEnvio, corpoJson: JSON.stringify({ number: g.whatsapp, body: L.join('\\n'), externalKey: 'iag-resumo' }) });
  gravar.push({ chave: flag, valor: String(agora), ttl: 2 * 86400 });
  gravar.push({ chave: 'iag_humano_' + g.conta + ':' + norm(g.whatsapp), valor: 'resumo', ttl: 30 * 86400 });
}
return [{ json: { hora, hoje, dia, envios, gravar, total: envios.length } }];`;

function trocar(f, nome, trocas) {
 const n = (f.nodes || []).find(x => x.name === nome);
 if (!n) throw Error('nó não encontrado: ' + nome);
 let code = n.parameters.jsCode;
 if (code.includes(MARCA_RG)) throw Error('já aplicado em ' + nome);
 for (const [de, para] of trocas) {
  const k = code.split(de).length - 1;
  if (k !== 1) throw Error(nome + ': trecho aparece ' + k + ' vezes: ' + de.slice(0, 70));
  code = code.replace(de, () => para);
 }
 n.parameters.jsCode = code;
}

function aplicarResumoGestor({ atend, resumo }) {
 const out = {};
 if (atend) { out.atend = JSON.parse(JSON.stringify(atend)); for (const [nome, t] of Object.entries(TROCAS_REL)) trocar(out.atend, nome, t); }
 if (resumo) {
  const r = out.resumo = JSON.parse(JSON.stringify(resumo));
  const pega = (nome) => { const n = r.nodes.find(x => x.name === nome); if (!n) throw Error('nó não encontrado: ' + nome); return n; };
  const mr = pega('Montar Resumos');
  if (mr.parameters.jsCode.includes(MARCA_RG) || r.nodes.some(x => x.name === 'Redis Follow-ups')) throw Error('já aplicado no Resumo do Dia');
  mr.parameters.jsCode = MONTAR_RESUMOS;
  // rel_ e uso_ do dia certo (ontem de manhã)
  const rr = pega('Redis Relatorio'), ru = pega('Redis Uso');
  const velho = "new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10)";
  for (const n of [rr, ru]) {
   if (!String(n.parameters.keyPattern).includes(velho)) throw Error(n.name + ': padrão de chave mudou');
   n.parameters.keyPattern = n.parameters.keyPattern.replace(velho, DIA_EXPR);
  }
  // nó novo: fichas do follow-up, entre "Redis Enviados" e "Montar Resumos"
  const ra = pega('Redis Atividade'), re = pega('Redis Enviados');
  const nf = JSON.parse(JSON.stringify(ra));
  nf.name = 'Redis Follow-ups';
  nf.id = 'a7c0f0de-' + [4, 4, 4, 12].map(t => Array.from({ length: t }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('')).join('-'); nf.parameters = { ...ra.parameters, keyPattern: 'iag_fu_*' };
  nf.position = [re.position[0] + 110, re.position[1] + 180];
  r.nodes.push(nf);
  if (!r.connections['Redis Enviados'] || r.connections['Redis Enviados'].main[0][0].node !== 'Montar Resumos') throw Error('ligação Redis Enviados → Montar Resumos mudou');
  r.connections['Redis Enviados'].main[0] = [{ node: 'Redis Follow-ups', type: 'main', index: 0 }];
  r.connections['Redis Follow-ups'] = { main: [[{ node: 'Montar Resumos', type: 'main', index: 0 }]] };
 }
 return out;
}

if (typeof module !== 'undefined') module.exports = { aplicarResumoGestor, MONTAR_RESUMOS, TROCAS_REL, DIA_EXPR, MARCA_RG };
