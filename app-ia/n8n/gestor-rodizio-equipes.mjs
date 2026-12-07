// LeadVox Gestor Auto — rodízio entre filas (equipes) e um gerente por equipe (07/12/2026, TopXcar).
// Configuração na tela do Gestor Auto (passo 2: várias filas; passo 3: vários gerentes com a equipe de cada um).
// O motor no n8n só lê a configuração. Trocas aplicadas nos 3 fluxos do Gestor Auto (cada "de" existe uma vez só):
//  • Ferramentas › Preparar Lead: escolhe a fila da vez (lead qualificado e o "sem resposta", que também passa por aqui)
//    e manda os gerentes daquela equipe para os avisos. A vez e a carteira (cliente que volta cai na mesma equipe) ficam
//    em $getWorkflowStaticData('global') (rodizioFilaGestor / carteiraFilaGestor), por loja.
//  • Ferramentas › Montar Avisos: aviso do lead para cada gerente da equipe.
//  • Eventos e Motor › Decidir Ações / Montar Chamadas: "lead esperando vendedor" vai para todos os gerentes.
//  • Resumos › Uma Loja por Item / Montar Resumo: resumo do dia para todos os gerentes.
// Loja com uma fila só e um gerente só continua exatamente como antes.
// Também em 07/12 (Ferramentas › Montar Resposta, vale para todas as lojas): o estoque manda UMA foto (a principal);
// consulta com "mais fotos <modelo>" manda as próximas (até 5). Antes mandava 5 de uma vez.

const FILA_DA_VEZ = `;
// ${'LeadVox Gestor — rodízio entre filas (equipes)'}
{
 const __o = __r[0].json, __av = (c.avisos || {}), __fl = (Array.isArray(d.filas) ? d.filas : []).filter(q => q && Number(q.id));
 if (__o.acao === 'interna' && __fl.length > 1) {
  const __sd = $getWorkflowStaticData('global'); __sd.rodizioFilaGestor = __sd.rodizioFilaGestor || {}; __sd.carteiraFilaGestor = __sd.carteiraFilaGestor || {};
  const __ch = String(l.chave), __tel = String(v.tel || '').replace(/\\D/g, ''), __ck = __ch + ':' + __tel;
  const __antes = __tel && __sd.carteiraFilaGestor[__ck] ? __fl.find(q => Number(q.id) === Number(__sd.carteiraFilaGestor[__ck].filaId)) : null;
  let __q, __volta = false;
  if (__antes) { __q = __antes; __volta = true; }
  else { const __p = (Number(__sd.rodizioFilaGestor[__ch]) || 0) % __fl.length; __sd.rodizioFilaGestor[__ch] = __p + 1; __q = __fl[__p]; }
  if (__tel) __sd.carteiraFilaGestor[__ck] = { filaId: Number(__q.id), ts: Date.now() };
  const __ks = Object.keys(__sd.carteiraFilaGestor);
  if (__ks.length > 3000) { const __lim = Date.now() - 90 * 864e5; __ks.forEach(k => { if ((__sd.carteiraFilaGestor[k].ts || 0) < __lim) delete __sd.carteiraFilaGestor[k]; }); }
  __o.filaId = Number(__q.id); __o.filaNome = String(__q.nome || '');
  if (typeof __o.resumo === 'string') __o.resumo += '\\nEquipe: ' + (__q.nome || 'Fila ' + __q.id) + (__volta ? ' (cliente já era desta equipe)' : ' (rodízio entre as equipes)');
 }
 const __gs = (Array.isArray(__av.gerentes) ? __av.gerentes : []).filter(x => x && x.fone);
 if (__gs.length) {
  const __alvo = __gs.filter(x => !x.filaId || Number(x.filaId) === Number(__o.filaId));
  __o.gerentes = [...new Set(__alvo.map(x => x.fone))];
  __o.gerente = __o.gerentes[0] || '';
 }
}
return __r;`;

const TROCAS = {
 GestorAutoFerram1: {
  'Preparar Lead': [['return [{json:{', 'const __r=[{json:{'], ['@@FIM', FILA_DA_VEZ]],
  'Montar Avisos': [["envios.push({numero:p.gerente,texto:msgGerente,quem:'gerente'});",
   "[...new Set(Array.isArray(p.gerentes)&&p.gerentes.length?p.gerentes:[p.gerente])].filter(Boolean).forEach(n=>envios.push({numero:n,texto:msgGerente,quem:'gerente'}));"]]
 },
 GestorAutoMotor01: {
  'Decidir Ações': [["gerente:a.gerente||'',", "gerente:a.gerente||'',gerentes:(Array.isArray(a.gerentes)?a.gerentes:[]).map(x=>x&&x.fone).filter(Boolean),"]],
  'Montar Chamadas': [["zap(x,x.gerente,x.texto,'espera');", "[...new Set(Array.isArray(x.gerentes)&&x.gerentes.length?x.gerentes:[x.gerente])].filter(Boolean).forEach(n=>zap(x,n,x.texto,'espera'));"]]
 },
 GestorAutoResumo1: {
  'Uma Loja por Item': [["gerente:a.gerente||'',", "gerente:a.gerente||'',gerentes:(Array.isArray(a.gerentes)?a.gerentes:[]).map(x=>x&&x.fone).filter(Boolean),"]],
  'Montar Resumo': [['[L.dono,L.gerente]', '[L.dono,L.gerente,...(Array.isArray(L.gerentes)?L.gerentes:[])]']]
 }
};

// aplica numa cópia do fluxo; falha se algum trecho não existir exatamente uma vez (fluxo mudou ou já foi aplicado)
function aplicarRodizioEquipes(id, wf) {
 const w = JSON.parse(JSON.stringify(wf));
 for (const [nome, lista] of Object.entries(TROCAS[id] || {})) {
  const n = w.nodes.find(x => x.name === nome); if (!n) throw new Error(id + ': sem o nó ' + nome);
  let c = n.parameters.jsCode;
  for (const [de, para] of lista) {
   if (de === '@@FIM') { c = c.trimEnd() + para; continue; }
   const k = c.split(de).length - 1; if (k !== 1) throw new Error(id + ' › ' + nome + ': trecho achado ' + k + 'x');
   c = c.replace(de, () => para);
  }
  n.parameters.jsCode = c;
 }
 return w;
}

export { aplicarRodizioEquipes, TROCAS, FILA_DA_VEZ };
