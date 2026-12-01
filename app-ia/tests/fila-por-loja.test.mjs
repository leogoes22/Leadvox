import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// LeadVox Gestor — fila por loja dentro do departamento (app-ia/n8n/fila-por-loja.js)
const src=readFileSync(new URL('../n8n/fila-por-loja.js',import.meta.url),'utf8');
const mod={exports:{}};new Function('module',src)(mod);
const F=mod.exports;

const norm=v=>String(v||'').toLowerCase();
const s=v=>String(v??'').trim();
// roda o bloco "escolher a loja" e, em seguida, o rodízio de usuários simples (mesma regra do motor) dentro da loja escolhida
const sd={};
function lead(tel,setorBase,{usuarioId=0,humano=true,pessoa=null}={}){
 const $=n=>({first:()=>({json:{usuarioId}})});
 const r={conta:'ervatti',tel,transf:{pessoa}};
 const corpo=F.ESCOLHER_LOJA_DEP+'\nreturn {setor,__lojaRod,__lojaDep};';
 const out=new Function('$','$getWorkflowStaticData','r','humano','setor','filaId','norm','s','__ac','__acFila','__lojaRod',corpo)($,()=>sd,r,humano,setorBase,62,norm,s,false,false,null);
 // rodízio de usuários (igual ao do motor, com a chave da loja)
 const st=out.setor,ch=r.conta+':62'+(st.__loja?':'+norm(st.__loja):'');
 sd.rodizioIag=sd.rodizioIag||{};const pos=(Number(sd.rodizioIag[ch])||0)%st.vendedores.length;sd.rodizioIag[ch]=pos+1;
 return {loja:out.__lojaDep,usuario:st.vendedores[pos].nome,lojaRod:out.__lojaRod};
}
const dep=(vend)=>({nome:'Comercial',distribuicao:'rodizio',vendedores:vend});
const V=(id,nome,loja)=>({id,nome,loja});

test('duas lojas, dois usuários cada: Matriz/1, Filial/1, Matriz/2, Filial/2, volta ao começo', () => {
 for(const k of Object.keys(sd))delete sd[k];
 const d=dep([V(1,'Ana','Matriz'),V(2,'Bia','Matriz'),V(3,'Caio','Filial'),V(4,'Duda','Filial')]);
 const seq=['1','2','3','4','5','6'].map(t=>lead(t,d)).map(x=>x.loja+'/'+x.usuario);
 assert.deepEqual(seq,['Matriz/Ana','Filial/Caio','Matriz/Bia','Filial/Duda','Matriz/Ana','Filial/Caio']);
});

test('loja desigual (3 na Matriz, 1 na Filial): a divisão é igual por loja, não por usuário', () => {
 for(const k of Object.keys(sd))delete sd[k];
 const d=dep([V(1,'A','Matriz'),V(2,'B','Matriz'),V(3,'C','Matriz'),V(4,'D','Filial')]);
 const lojas=['1','2','3','4','5','6'].map(t=>lead(t,d).loja);
 assert.deepEqual(lojas,['Matriz','Filial','Matriz','Filial','Matriz','Filial']);
});

test('cliente que volta fica na mesma loja e não gasta a vez; dono atual do ticket manda na loja', () => {
 for(const k of Object.keys(sd))delete sd[k];
 const d=dep([V(1,'Ana','Matriz'),V(3,'Caio','Filial')]);
 assert.equal(lead('1',d).loja,'Matriz');
 assert.equal(lead('2',d).loja,'Filial');
 const volta=lead('1',d);assert.equal(volta.loja,'Matriz');assert.equal(volta.lojaRod.carteira,true);
 assert.equal(lead('3',d).loja,'Matriz','a vez continua de onde estava (a volta não gastou)');
 assert.equal(lead('9',d,{usuarioId:3}).loja,'Filial','o ticket já está com o Caio (Filial)');
});

test('sem lojas, uma loja só, fila pendente, IA continua ou pessoa escolhida: nada muda', () => {
 for(const k of Object.keys(sd))delete sd[k];
 const base=[V(1,'Ana',''),V(2,'Bia','')];
 assert.equal(lead('1',dep(base)).loja,'', 'sem loja');
 assert.equal(lead('2',dep([V(1,'Ana','Matriz'),V(2,'Bia','Matriz')])).loja,'', 'uma loja só');
 const fila={...dep([V(1,'Ana','Matriz'),V(2,'Bia','Filial')]),distribuicao:'fila'};
 const f=new Function('$','$getWorkflowStaticData','r','humano','setor','filaId','norm','s','__ac','__acFila','__lojaRod',F.ESCOLHER_LOJA_DEP+'\nreturn {setor,__lojaDep};')(()=>({first:()=>({json:{}})}),()=>sd,{conta:'x',tel:'1',transf:{}},true,fila,62,norm,s,false,false,null);
 assert.equal(f.__lojaDep,'');assert.equal(f.setor.vendedores.length,2);
 const p=new Function('$','$getWorkflowStaticData','r','humano','setor','filaId','norm','s','__ac','__acFila','__lojaRod',F.ESCOLHER_LOJA_DEP+'\nreturn {__lojaDep};')(()=>({first:()=>({json:{}})}),()=>sd,{conta:'x',tel:'1',transf:{pessoa:{id:5}}},true,dep([V(1,'Ana','Matriz'),V(2,'Bia','Filial')]),62,norm,s,false,false,null);
 assert.equal(p.__lojaDep,'','transferência para uma pessoa não passa pela fila de lojas');
});

test('aplicar: trocas entram uma vez, contam a loja no relatório e no resumo; segunda vez recusa', () => {
 const fila={nodes:[{name:'Fila de Envio',parameters:{jsCode:"x\nlet vendedorRod = null;\nif (!(__ac && !__acFila) && humano && y\nconst __ch = r.conta + ':' + (filaId || norm(setor.nome));\n  transf = { setor: nomeSetor, filaId, mesmoDepto, z"}},
  {name:'REL Contar',parameters:{jsCode:"  if (tr.humano && __pgR && __pgR.deTipo === 'followup_fim') m.push('fim_followup');\n"}}]};
 const resumo={nodes:[{name:'Montar Resumos',parameters:{jsCode:"const setores = lista(r, 'setor_'), vendedores = lista(r, 'vend_');"}}]};
 const o=F.aplicarFilaPorLoja({atend:fila,resumo});
 const c=o.atend.nodes[0].parameters.jsCode;
 assert.match(c,/let __lojaDep = '';/);assert.match(c,/\(setor\.__loja \? ':' \+ norm\(setor\.__loja\) : ''\)/);assert.match(c,/loja: s\(\(setor && setor\.__loja\) \|\| ''\), filaId/);
 assert.match(o.atend.nodes[1].parameters.jsCode,/m\.push\('loja_' \+/);
 assert.match(o.resumo.nodes[0].parameters.jsCode,/lojasL\.length \? lojasL : lista\(r, 'setor_'\)/);
 assert.throws(()=>F.aplicarFilaPorLoja({atend:o.atend}),/já aplicado/);
 assert.throws(()=>F.aplicarFilaPorLoja({resumo:o.resumo}),/já aplicado/);
});

test('painel: cada usuário do rodízio ganha o campo Loja e ele é salvo junto', () => {
 const js=readFileSync(new URL('../public/painel.js',import.meta.url),'utf8');
 assert.match(js,/data-vloja=/);assert.match(js,/e\.target\.dataset\.vloja/);assert.match(js,/loja: s\.loja|loja: v\.loja|\.loja/);
});

test('no Simulador (sem __lojaRod declarado) o bloco não dá erro e ainda escolhe a loja', () => {
 for(const k of Object.keys(sd))delete sd[k];
 const d=dep([V(1,'Ana','Matriz'),V(3,'Caio','Filial')]);
 const rodar=(tel)=>new Function('$','$getWorkflowStaticData','r','humano','setor','filaId','norm','s','__ac','__acFila',F.ESCOLHER_LOJA_DEP+'\nreturn {loja:__lojaDep};')(()=>({first:()=>({json:{}})}),()=>sd,{conta:'x',tel,transf:{}},true,d,62,norm,s,false,false).loja;
 assert.deepEqual([rodar('1'),rodar('2'),rodar('3')],['Matriz','Filial','Matriz']);
});
