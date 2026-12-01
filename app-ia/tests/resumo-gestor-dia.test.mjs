import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// LeadVox Gestor — resumo detalhado para o dono (app-ia/n8n/resumo-gestor-dia.js)
const src=readFileSync(new URL('../n8n/resumo-gestor-dia.js',import.meta.url),'utf8');
const mod={exports:{}};new Function('module',src)(mod);
const G=mod.exports;

// roda o Montar Resumos com o relógio parado em "agoraSP" (horário de Brasília)
const rodar=(dados,agoraSP)=>{
 const RealDate=Date, fixo=RealDate.parse(agoraSP+'Z')+3*3600e3;
 class D extends RealDate{constructor(...a){super(...(a.length?a:[fixo]));} static now(){return fixo;}}
 const $=(n)=>({first:()=>({json:dados[n]||{}})});
 return new Function('$','Date',G.MONTAR_RESUMOS)($,D)[0].json;
};
const URL_ENVIO='https://chatapi.leadvox.com.br/v1/api/external/x/?token=t';
const aviso=(hora)=>({'iag_avisos_loja-1_ag':JSON.stringify({conta:'loja-1',whatsapp:'5521999990000',hora,urlEnvio:URL_ENVIO,empresa:'Loja Um',agenteNome:'Isabela'})});
const rel=(dia,o)=>Object.fromEntries(Object.entries(o).map(([k,v])=>['rel_iag_loja-1_'+dia+'_'+k,String(v)]));
const ficha=(o)=>JSON.stringify({teste:false,transferido:false,ultimaCli:Date.parse('2026-12-02T09:00:00Z'),toques:[{},{}],feitos:[],...o});

test('às 7h: resumo de ONTEM com leads, equipe, lojas, vendedores, com a IA e em follow-up', () => {
 const r=rodar({
  'Redis Avisos':aviso(7),
  'Redis Relatorio':{...rel('2026-12-01',{conversas:20,novos:15,transferidos:12,fim_followup:4,'setor_loja-1':7,'setor_loja-2':5,'vend_joao':6,'vend_maria':4}),...rel('2026-12-02',{conversas:2})},
  'Redis Follow-ups':{'iag_fu_loja-1:1':ficha({}),'iag_fu_loja-1:2':ficha({feitos:[0]}),'iag_fu_loja-1:3':ficha({feitos:[0,1]}),'iag_fu_loja-1:4':ficha({transferido:true}),'iag_fu_loja-1:5':ficha({teste:true}),'iag_fu_loja-2:1':ficha({})}
 },'2026-12-02T07:02:00');
 assert.equal(r.dia,'2026-12-01');assert.equal(r.total,1);
 const txt=JSON.parse(r.envios[0].corpoJson).body;
 assert.match(txt,/Resumo de ontem · Loja Um\* \(01\/12\)/);
 assert.match(txt,/Leads do dia: 20\* \(15 clientes novos\)/);
 assert.match(txt,/Passados para a equipe: \*12\* \(4 porque não responderam ao follow-up\)/);
 assert.match(txt,/Por equipe \/ loja\*\n   • Loja 1: \*7\*\n   • Loja 2: \*5\*/);
 assert.match(txt,/Por vendedor\*\n   • Joao: \*6\*\n   • Maria: \*4\*\n   • Na fila da equipe \(sem vendedor definido pela IA\): \*2\*/);
 assert.match(txt,/Com a IA, sem ninguém da equipe \(últimos 7 dias\): \*1\*/);
 assert.match(txt,/Em follow-up: \*2\*/);
 assert.match(txt,/LeadVox Gestor/);
 assert.equal(r.gravar[0].chave,'iag_resumo_env_loja-1_5521999990000_2026-12-02');
});

test('à noite continua sendo o resumo de hoje; outra hora não manda; não repete no dia', () => {
 const d={'Redis Avisos':aviso(19),'Redis Relatorio':rel('2026-12-02',{conversas:3,transferidos:1})};
 const r=rodar(d,'2026-12-02T19:02:00');
 assert.equal(r.dia,'2026-12-02');assert.match(JSON.parse(r.envios[0].corpoJson).body,/Resumo de hoje/);
 assert.doesNotMatch(JSON.parse(r.envios[0].corpoJson).body,/Por vendedor/,'sem rodízio não mostra vendedor');
 assert.equal(rodar(d,'2026-12-02T18:02:00').total,0);
 assert.equal(rodar({...d,'Redis Enviados':{'iag_resumo_env_loja-1_5521999990000_2026-12-02':'1'}},'2026-12-02T19:02:00').total,0);
});

test('aplicar: REL Contar conta vendedor e fim do follow-up; Resumo ganha o nó das fichas e o dia certo', () => {
 const atend={nodes:[{name:'REL Contar',parameters:{jsCode:G.TROCAS_REL['REL Contar'][0][0]}}]};
 const velho="new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10)";
 const resumo={nodes:[{name:'Montar Resumos',parameters:{jsCode:'x'}},{name:'Redis Relatorio',parameters:{keyPattern:'=rel_iag_*_{{ '+velho+' }}_*'}},
  {name:'Redis Uso',parameters:{keyPattern:'=uso_iag_*_{{ '+velho+' }}'}},{name:'Redis Atividade',id:'1',position:[0,0],parameters:{operation:'keys',keyPattern:'atv_iag_*'},credentials:{redis:{id:'r'}}},
  {name:'Redis Enviados',position:[100,0],parameters:{}}],connections:{'Redis Enviados':{main:[[{node:'Montar Resumos',type:'main',index:0}]]}}};
 const out=G.aplicarResumoGestor({atend,resumo});
 assert.match(out.atend.nodes[0].parameters.jsCode,/'vend_' \+ String\(tr\.vendedor\.nome\)/);
 assert.match(out.atend.nodes[0].parameters.jsCode,/fim_followup/);
 const nf=out.resumo.nodes.find(n=>n.name==='Redis Follow-ups');
 assert.equal(nf.parameters.keyPattern,'iag_fu_*');assert.deepEqual(nf.credentials,{redis:{id:'r'}});assert.notEqual(nf.id,'1');
 assert.equal(out.resumo.connections['Redis Enviados'].main[0][0].node,'Redis Follow-ups');
 assert.equal(out.resumo.connections['Redis Follow-ups'].main[0][0].node,'Montar Resumos');
 assert.ok(out.resumo.nodes[1].parameters.keyPattern.includes('86400000'));
 assert.throws(()=>G.aplicarResumoGestor({resumo:out.resumo}),/já aplicado/);
 assert.throws(()=>G.aplicarResumoGestor({atend:out.atend}),/já aplicado/);
});
