// LeadVox Gestor — fila por loja PROPORCIONAL (04/12/2026, pedido da Ervatti: Matriz 4 vendedores, Filial 6).
// Antes: a vez girava 1 para 1 entre as lojas (Matriz → Filial → Matriz…). Com lojas de tamanhos diferentes, cada vendedor
// da loja menor recebia mais (Matriz 1,5 lead para cada 1 da Filial).
// Agora: a loja da vez sai de um revezamento ponderado pelo número de usuários de cada loja (round-robin suave):
// as lojas continuam se alternando (F M F M F F M…), dentro de cada loja segue o rodízio de usuários de sempre,
// e no fim todos os usuários recebem a mesma quantidade. Entrou ou saiu alguém de uma loja: o peso se ajusta sozinho.
// A carteira não muda: cliente que já era de uma loja/usuário volta para ele sem gastar a vez de ninguém.
// Pesos em $getWorkflowStaticData('global').pesoLojaDepIag. Aplicar sobre a Fila de Envio que já tem a fila por loja.
const DE_LOJA = "if (__lojaEsc === null || __lojaEsc === undefined) { const __pD = (Number(__sdD.rodizioLojaDepIag[__chD]) || 0) % __nomesL.length; __sdD.rodizioLojaDepIag[__chD] = __pD + 1; __lojaEsc = __nomesL[__pD]; __jaEra = false; }";
const PARA_LOJA = "if (__lojaEsc === null || __lojaEsc === undefined) {\n" +
"    // LeadVox Gestor — fila por loja proporcional: loja da vez pelo peso (nº de usuários), todos recebem igual\n" +
"    __sdD.pesoLojaDepIag = __sdD.pesoLojaDepIag || {};\n" +
"    const __cw = __sdD.pesoLojaDepIag[__chD] = __sdD.pesoLojaDepIag[__chD] || {};\n" +
"    const __tam = {}; setor.vendedores.forEach(v => { const l = __ln(v); __tam[l] = (__tam[l] || 0) + 1; });\n" +
"    let __tot = 0, __best = null;\n" +
"    __nomesL.forEach(l => { __cw[l] = (Number(__cw[l]) || 0) + __tam[l]; __tot += __tam[l]; if (__best === null || __cw[l] > __cw[__best]) __best = l; });\n" +
"    __cw[__best] -= __tot; Object.keys(__cw).forEach(l => { if (!__nomesL.includes(l)) delete __cw[l]; });\n" +
"    __sdD.rodizioLojaDepIag[__chD] = (Number(__sdD.rodizioLojaDepIag[__chD]) || 0) + 1;\n" +
"    __lojaEsc = __best; __jaEra = false;\n" +
"  }";
function aplicarLojaProporcional(atendOrig) {
  const atend = JSON.parse(JSON.stringify(atendOrig));
  const n = atend.nodes.find(x => x.name === 'Fila de Envio'); if (!n) throw new Error('sem o nó Fila de Envio');
  const c = n.parameters.jsCode, k = c.split(DE_LOJA).length - 1;
  if (k !== 1) throw new Error('Fila de Envio: trecho da loja achado ' + k + 'x');
  n.parameters.jsCode = c.replace(DE_LOJA, () => PARA_LOJA);
  return atend;
}
if (typeof module !== 'undefined') module.exports = { aplicarLojaProporcional, DE_LOJA, PARA_LOJA };
