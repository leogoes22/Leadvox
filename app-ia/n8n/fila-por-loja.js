// LeadVox Gestor — fila por loja DENTRO de um departamento (01/12/2026, pedido da Ervatti: Matriz e Filial).
// Painel → Ações e regras → Departamentos → (rodízio) → cada usuário marcado ganha o campo "Loja" (ex.: Matriz, Filial).
// Departamento com usuários em 2 ou mais lojas: o lead novo gira entre as LOJAS (Matriz → Filial → Matriz…) e, dentro da loja
// da vez, segue o rodízio de usuários que já existe (mesma vez, mesma carteira, mesma troca por tempo).
//   lead 1 → Matriz / usuário 1, lead 2 → Filial / usuário 1, lead 3 → Matriz / usuário 2, lead 4 → Filial / usuário 2…
// • Cliente que já era de um usuário de uma loja volta para a MESMA loja (e o mesmo usuário), sem gastar a vez de ninguém.
// • O ticket continua indo para a MESMA fila (filaId) do departamento; só o usuário muda. Sem "Loja" preenchida = como sempre.
// • A nota interna mostra a loja; o resumo do dono conta por loja (loja_<nome>).
// A vez e a carteira das lojas ficam em $getWorkflowStaticData('global') (rodizioLojaDepIag / carteiraLojaDepIag).
// Cada "de" tem de existir uma única vez; se o fluxo mudar, nada é salvo.
// Uso: aplicarFilaPorLoja({ atend, resumo }) → cópias trocadas (falha se o fluxo mudou ou já foi aplicado).

const MARCA_FL = 'LeadVox Gestor — fila por loja';

// bloco que entra na Fila de Envio, antes do rodízio de usuários (testado sozinho em tests/fila-por-loja.test.mjs)
const ESCOLHER_LOJA_DEP = `// ${MARCA_FL}: usuários do departamento com "Loja" → gira entre as lojas e depois entre os usuários da loja da vez
let __lojaDep = '';
if (!(__ac && !__acFila) && humano && !(r.transf.pessoa && r.transf.pessoa.id) && setor && setor.distribuicao === 'rodizio' && Array.isArray(setor.vendedores) && setor.vendedores.length) {
  const __ln = (v) => s(v && v.loja);
  const __nomesL = [...new Set(setor.vendedores.map(__ln))];
  if (__nomesL.length >= 2) {
    const __sdD = $getWorkflowStaticData('global'); __sdD.rodizioLojaDepIag = __sdD.rodizioLojaDepIag || {}; __sdD.carteiraLojaDepIag = __sdD.carteiraLojaDepIag || {};
    const __chD = r.conta + ':' + (filaId || norm(setor.nome)), __ckD = __chD + ':' + r.tel;
    let __usuD = 0; try { __usuD = Number($('Entrada').first().json.usuarioId) || 0; } catch (e) {}
    const __donoD = setor.vendedores.find(v => Number(v.id) === __usuD);
    const __cartD = __sdD.carteiraLojaDepIag[__ckD];
    let __lojaEsc = __donoD ? __ln(__donoD) : (__cartD && __nomesL.includes(__cartD.loja) ? __cartD.loja : null), __jaEra = true;
    if (__lojaEsc === null || __lojaEsc === undefined) { const __pD = (Number(__sdD.rodizioLojaDepIag[__chD]) || 0) % __nomesL.length; __sdD.rodizioLojaDepIag[__chD] = __pD + 1; __lojaEsc = __nomesL[__pD]; __jaEra = false; }
    __sdD.carteiraLojaDepIag[__ckD] = { loja: __lojaEsc, ts: Date.now() };
    const __ksD = Object.keys(__sdD.carteiraLojaDepIag); if (__ksD.length > 3000) { const __limD = Date.now() - 90 * 864e5; __ksD.forEach(k => { if ((__sdD.carteiraLojaDepIag[k].ts || 0) < __limD) delete __sdD.carteiraLojaDepIag[k]; }); }
    __lojaDep = __lojaEsc || 'Sem loja';
    setor = { ...setor, vendedores: setor.vendedores.filter(v => __ln(v) === __lojaEsc), __loja: __lojaDep };
    if (typeof __lojaRod !== 'undefined' && !__lojaRod) __lojaRod = { nome: __lojaDep, carteira: __jaEra };   // o Simulador não tem __lojaRod
  }
}
`;

const TROCAS_FL = {
 'Fila de Envio': [
  ["let vendedorRod = null;\nif (!(__ac && !__acFila) && humano",
   ESCOLHER_LOJA_DEP + "let vendedorRod = null;\nif (!(__ac && !__acFila) && humano"],
  ["const __ch = r.conta + ':' + (filaId || norm(setor.nome));",
   "const __ch = r.conta + ':' + (filaId || norm(setor.nome)) + (setor.__loja ? ':' + norm(setor.__loja) : '');"],
  ["transf = { setor: nomeSetor, filaId, mesmoDepto,",
   "transf = { setor: nomeSetor, loja: s((setor && setor.__loja) || ''), filaId, mesmoDepto,"]
 ],
 'REL Contar': [
  ["  if (tr.humano && __pgR && __pgR.deTipo === 'followup_fim') m.push('fim_followup');\n",
   "  if (tr.humano && __pgR && __pgR.deTipo === 'followup_fim') m.push('fim_followup');\n" +
   "  // " + MARCA_FL + ": quantos foram para cada loja\n" +
   "  if (tr.humano && tr.loja) m.push('loja_' + String(tr.loja).trim().toLowerCase().replace(/\\s+/g, '-').replace(/[^\\p{L}\\p{N}-]/gu, '').slice(0, 30));\n"]
 ]
};

// resumo do dono: com lojas dentro do departamento, "Por equipe / loja" lista as lojas
const TROCAS_RESUMO = {
 'Montar Resumos': [
  ["const setores = lista(r, 'setor_'), vendedores = lista(r, 'vend_');",
   "const lojasL = lista(r, 'loja_'), setores = lojasL.length ? lojasL : lista(r, 'setor_'), vendedores = lista(r, 'vend_');   // " + MARCA_FL]
 ]
};

function trocar(f, tabela) {
 for (const [nome, trocas] of Object.entries(tabela)) {
  const n = (f.nodes || []).find(x => x.name === nome);
  if (!n) throw Error('nó não encontrado: ' + nome);
  let code = n.parameters.jsCode;
  if (code.includes(MARCA_FL)) throw Error('já aplicado em ' + nome);
  for (const [de, para] of trocas) {
   const k = code.split(de).length - 1;
   if (k !== 1) throw Error(nome + ': trecho aparece ' + k + ' vezes: ' + de.slice(0, 70));
   code = code.replace(de, () => para);
  }
  n.parameters.jsCode = code;
 }
}

function aplicarFilaPorLoja({ atend, resumo }) {
 const out = {};
 if (atend) { out.atend = JSON.parse(JSON.stringify(atend)); trocar(out.atend, TROCAS_FL); }
 if (resumo) { out.resumo = JSON.parse(JSON.stringify(resumo)); trocar(out.resumo, TROCAS_RESUMO); }
 return out;
}

if (typeof module !== 'undefined') module.exports = { aplicarFilaPorLoja, ESCOLHER_LOJA_DEP, TROCAS_FL, TROCAS_RESUMO, MARCA_FL };
