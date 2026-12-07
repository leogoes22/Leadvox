import test from 'node:test';
import assert from 'node:assert/strict';
import {aplicarRodizioEquipes} from '../n8n/gestor-rodizio-equipes.mjs';

// Preparar Lead parecido com o do n8n (a última instrução é o return do item)
const PREP="const l=$json&&$json.chave?$json:null;\nconst c=l.config||{},s=l.segredos||{},d=c.destino||{},v=$('Validar Lead').first().json;\nconst resumo='Cliente: '+v.nome;\nreturn [{json:{acao:d.modo==='interna'?'interna':'autocerto',filaId:Number(d.filaId)||0,resumo,chave:l.chave,gerente:(c.avisos||{}).gerente||''}}];";
const wf=()=>({nodes:[{name:'Preparar Lead',parameters:{jsCode:PREP}},{name:'Montar Avisos',parameters:{jsCode:"const envios=[];if(p.gerente) envios.push({numero:p.gerente,texto:msgGerente,quem:'gerente'});"}}]});
const rodar=(code,loja,tel,sd)=>new Function('$json','$','$getWorkflowStaticData',code)(loja,()=>({first:()=>({json:{nome:'Ana',tel}})}),()=>sd);

test('alterna entre as filas, volta para a 1ª e o cliente que volta cai na mesma equipe',()=>{
 const code=aplicarRodizioEquipes('GestorAutoFerram1',wf()).nodes[0].parameters.jsCode;
 const loja={chave:'topxcar-1',config:{destino:{modo:'interna',filaId:'18',filas:[{id:'18',nome:'Natália'},{id:'19',nome:'Cristopher'},{id:'23',nome:'Guilherme'}]},
  avisos:{gerente:'5521911111111',gerentes:[{fone:'5521911111111',filaId:'18'},{fone:'5521922222222',filaId:'19'},{fone:'5521933333333',filaId:'23'},{fone:'5521944444444',filaId:''}]}}};
 const sd={};
 const f=['5521900000001','5521900000002','5521900000003','5521900000004'].map(t=>rodar(code,loja,t,sd)[0].json);
 assert.deepEqual(f.map(x=>x.filaId),[18,19,23,18]);
 assert.match(f[1].resumo,/Equipe: Cristopher \(rodízio/);
 assert.deepEqual(f[1].gerentes,['5521922222222','5521944444444']);
 const volta=rodar(code,loja,'5521900000002',sd)[0].json;
 assert.equal(volta.filaId,19);assert.match(volta.resumo,/já era desta equipe/);
 assert.equal(rodar(code,loja,'5521900000005',sd)[0].json.filaId,19); // a vez não andou com o cliente que voltou
});
test('loja com uma fila só e um gerente só continua igual',()=>{
 const code=aplicarRodizioEquipes('GestorAutoFerram1',wf()).nodes[0].parameters.jsCode;
 const r=rodar(code,{chave:'bela',config:{destino:{modo:'externa',filaId:'246'},avisos:{gerente:'5521955555555'}}},'5521900000001',{})[0].json;
 assert.equal(r.filaId,246);assert.equal(r.gerente,'5521955555555');assert.equal(r.gerentes,undefined);assert.equal(r.resumo,'Cliente: Ana');
});
test('aviso do lead sai para cada gerente da equipe; aplicar duas vezes falha',()=>{
 const w=aplicarRodizioEquipes('GestorAutoFerram1',wf());
 const envios=new Function('p','msgGerente',w.nodes[1].parameters.jsCode+';return envios;')({gerente:'1',gerentes:['1','2']},'oi');
 assert.deepEqual(envios.map(e=>e.numero),['1','2']);
 assert.throws(()=>aplicarRodizioEquipes('GestorAutoFerram1',w),/achado 0x/);
});
