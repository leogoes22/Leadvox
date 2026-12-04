import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ld=f=>{const m={exports:{}};vm.runInNewContext(fs.readFileSync(new URL(f,import.meta.url),'utf8'),{module:m});return m.exports;};
const p=ld('../n8n/fila-por-loja-proporcional.js');
const f=ld('../n8n/fila-por-loja.js');

test('o trecho da loja existe uma vez no bloco da fila por loja e a troca não se aplica duas vezes',()=>{
 assert.equal(f.ESCOLHER_LOJA_DEP.split(p.DE_LOJA).length-1,1);
 const atend={nodes:[{name:'Fila de Envio',parameters:{jsCode:f.ESCOLHER_LOJA_DEP}}]};
 const novo=p.aplicarLojaProporcional(atend);
 assert.ok(novo.nodes[0].parameters.jsCode.includes('pesoLojaDepIag'));
 assert.throws(()=>p.aplicarLojaProporcional(novo));
});

test('Matriz 4 e Filial 6: lojas alternando e todos os vendedores recebem igual',()=>{
 const escolher=new Function('setor','__ln','__nomesL','__sdD','__chD','let __lojaEsc=null,__jaEra=true;\n'+p.PARA_LOJA+'\nreturn __lojaEsc;');
 const vend=[...['A','I','D','G'].map(n=>({n,loja:'Matriz'})),...['C','Cl','Gi','L','M','V'].map(n=>({n,loja:'Filial'}))];
 const setor={vendedores:vend}, ln=v=>v.loja, nomes=['Matriz','Filial'], sd={rodizioLojaDepIag:{}}, vez={}, cont={};
 let seq='';
 for(let i=0;i<60;i++){const l=escolher(setor,ln,nomes,sd,'k');seq+=l[0];const lst=vend.filter(v=>v.loja===l);const q=(vez[l]||0)%lst.length;vez[l]=q+1;cont[lst[q].n]=(cont[lst[q].n]||0)+1;}
 assert.deepEqual(new Set(Object.values(cont)),new Set([6]));
 assert.ok(!/MM/.test(seq),'a Matriz nunca recebe dois seguidos');
 assert.ok(!/FFF/.test(seq),'a Filial nunca recebe três seguidos');
});
