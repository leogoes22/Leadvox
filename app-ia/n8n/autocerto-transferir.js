// LeadVox IA — AutoCerto + Comercial (01/12/2026, pedido da Bela Automóveis).
// Painel → Comportamento → Avisos → "Enviar o lead para o AutoCerto" ganha a chave
// "Também passar o atendimento para a equipe" → config.avisos.autocerto.transferir (desligada por padrão).
// Desligada: tudo como antes (o AutoCerto distribui; o ticket fica com a IA, que só acompanha).
// Ligada: na passagem a IA grava o lead no AutoCerto E transfere o ticket para a fila do setor (com o rodízio
// do setor, se houver); a IA fica em silêncio no atendimento, como numa passagem normal para a equipe.
// Atendimento e Simulador: só trocas no nó "Fila de Envio". Cada "de" tem de existir uma única vez; se não, nada muda.
// Uso no console do n8n: aplicarAutocertoTransferir(fluxo) → cópia trocada (falha se o fluxo mudou ou já foi aplicado).

const MARCA_ACT = 'LeadVox IA — AutoCerto + Comercial';

const TROCAS_ACT = {
 'Fila de Envio': [
  ["  const __iaCont = __iaContV || __ac;\n",
   "  // " + MARCA_ACT + ": com \"também passar para a equipe\", o ticket vai para a fila e a IA sai, como numa passagem normal\n" +
   "  const __acFila = __ac && __acCfg.transferir === true;\n" +
   "  const __iaCont = __iaContV || (__ac && !__acFila);\n"],
  ["if (!__ac && humano && !(r.transf.pessoa && r.transf.pessoa.id) && setor && setor.distribuicao === 'rodizio'",
   "if (!(__ac && !__acFila) && humano && !(r.transf.pessoa && r.transf.pessoa.id) && setor && setor.distribuicao === 'rodizio'"],
  ["    humano && __ac ? '_O lead vai para o AutoCerto",
   "    humano && __acFila ? '_O lead também vai para o AutoCerto. A IA fica em silêncio neste atendimento. Para devolver para ela, escreva #ia numa nota interna._' : humano && __ac ? '_O lead vai para o AutoCerto"],
  ["  if (__ac) estado.vendedor = { id: 0, nome: 'a nossa equipe',",
   "  if (__ac && !__acFila) estado.vendedor = { id: 0, nome: 'a nossa equipe',"],
  ["vendedor: __ac ? { id: 0, nome: 'a nossa equipe', whatsapp: '' } : vendedorRod ?",
   "vendedor: __ac && !__acFila ? { id: 0, nome: 'a nossa equipe', whatsapp: '' } : vendedorRod ?"]
 ]
};

function aplicarAutocertoTransferir(fluxo) {
 const f = JSON.parse(JSON.stringify(fluxo));
 for (const [nome, trocas] of Object.entries(TROCAS_ACT)) {
  const n = (f.nodes || []).find(x => x.name === nome);
  if (!n) throw Error('nó não encontrado: ' + nome);
  let code = n.parameters.jsCode;
  if (code.includes('__acFila')) throw Error('já aplicado em ' + nome);
  for (const [de, para] of trocas) {
   const k = code.split(de).length - 1;
   if (k !== 1) throw Error(nome + ': trecho aparece ' + k + ' vezes: ' + de.slice(0, 70));
   code = code.replace(de, () => para);
  }
  n.parameters.jsCode = code;
 }
 return f;
}

if (typeof module !== 'undefined') module.exports = { aplicarAutocertoTransferir, TROCAS_ACT };
