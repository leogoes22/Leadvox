import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// trocas do "AutoCerto + Comercial" (app-ia/n8n/autocerto-transferir.js) num trecho de mentira da Fila de Envio
const src=readFileSync(new URL('../n8n/autocerto-transferir.js',import.meta.url),'utf8');
const mod={exports:{}};new Function('module',src)(mod);
const {aplicarAutocertoTransferir,TROCAS_ACT}=mod.exports;

// cada "de" vira uma linha do trecho; as variáveis do nó real são simuladas em volta
const FILA=TROCAS_ACT['Fila de Envio'].map(([de])=>de).join('\n');
test('as trocas entram uma vez só e não entram de novo', () => {
 const f=aplicarAutocertoTransferir({nodes:[{name:'Fila de Envio',parameters:{jsCode:FILA}}]});
 const c=f.nodes[0].parameters.jsCode;
 assert.match(c,/const __acFila = __ac && __acCfg\.transferir === true;/);
 assert.match(c,/const __iaCont = __iaContV \|\| \(__ac && !__acFila\);/);
 assert.match(c,/if \(!\(__ac && !__acFila\) && humano/);
 assert.match(c,/humano && __acFila \? '_O lead também vai para o AutoCerto/);
 assert.match(c,/if \(__ac && !__acFila\) estado\.vendedor/);
 assert.match(c,/vendedor: __ac && !__acFila \?/);
 assert.throws(()=>aplicarAutocertoTransferir(f),/já aplicado/);
 assert.throws(()=>aplicarAutocertoTransferir({nodes:[{name:'Fila de Envio',parameters:{jsCode:'nada'}}]}),/aparece 0 vezes/);
});

test('sem "também passar": a IA continua; com: o ticket vai para a fila e a IA sai', () => {
 const iaCont=(cfg)=>{const __acCfg=cfg, humano=true, __iaContV=false; const __ac=!!(humano && __acCfg.ativo===true);
  const __acFila=__ac && __acCfg.transferir===true; return __iaContV || (__ac && !__acFila);};
 assert.equal(iaCont({ativo:true}),true,'padrão: como antes, a IA acompanha');
 assert.equal(iaCont({ativo:true,transferir:true}),false,'AutoCerto + Comercial: transfere');
 assert.equal(iaCont({ativo:false,transferir:true}),false,'AutoCerto desligado: passagem normal');
 // o trecho trocado usa exatamente essa regra
 const c=aplicarAutocertoTransferir({nodes:[{name:'Fila de Envio',parameters:{jsCode:FILA}}]}).nodes[0].parameters.jsCode;
 assert.ok(c.includes("const __acFila = __ac && __acCfg.transferir === true;\n  const __iaCont = __iaContV || (__ac && !__acFila);"));
});

test('painel: a escolha é salva em avisos.autocerto.transferir e começa desligada', () => {
 const js=readFileSync(new URL('../public/painel.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/id="cpAcModo"/);
 assert.match(js,/autocerto: \{ ativo: false, setor: '', codigoMidia: 12, interesse: 2, transferir: false \}/);
 assert.match(js,/transferir: \$\('cpAcModo'\)\.value === 'fila'/);
 assert.match(js,/\$\('cpAcModo'\)\.value = av\.autocerto\?\.transferir === true \? 'fila' : 'acompanha'/);
});
