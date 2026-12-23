import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const ler=f=>JSON.parse(fs.readFileSync(new URL('../n8n/'+f+'.json',import.meta.url),'utf8'));
const no=(w,n)=>w.nodes.find(x=>x.name===n);
const motor=ler('gestor-motor'),envio=ler('gestor-envio'),ferram=ler('gestor-ferramentas'),resumos=ler('gestor-resumos');
const TEL='5521987696766'; // número de teste
const atras=m=>new Date(Date.now()-m*60000).toISOString();
const ticket=(o={})=>({ticket_id:1,numero:TEL,nome:'Ana',user_id:null,cli_primeiro_em:atras(200),cli_ultimo_em:atras(150),loja_ultimo_em:atras(100),aguardando_desde:atras(100),toques:2,msgs:[],...o});
const decidir=(t,{on=true,extra={}}={})=>new Function('$input',no(motor,'Decidir Ações').parameters.jsCode)({first:()=>({json:{data:JSON.stringify([{chave:'x-00000001',apiToken:'t',
 config:{leadvox:{apiId:'a'},avisos:{gerente:'1',gerentes:[{fone:'1'},{fone:'2'}]},rotina:{semResposta:{on,prazo:60,toques:[20,40]}}},tickets:[t],...extra}])}})}).map(x=>x.json);
const montar=itens=>new Function('$input',no(motor,'Montar Chamadas').parameters.jsCode)({all:()=>itens.map(json=>({json}))}).map(x=>x.json);

test('motor: em produção; com SO_TESTE=true só age em número de teste',()=>{
 const n=no(motor,'Decidir Ações'),cod=n.parameters.jsCode,fora={numero:'5511900000000'};
 assert.match(cod,/^const SO_TESTE=false;$/m);
 assert.equal(decidir(ticket(fora))[0].acao,'encaminhar');
 n.parameters.jsCode=cod.replace('const SO_TESTE=false','const SO_TESTE=true');
 const r={id:1,resposta:'oi'};
 assert.deepEqual(decidir(ticket(fora)),[]);
 assert.deepEqual(decidir(ticket({lead:true}),{extra:{respostas:[{...r,...fora}]}}),[]);
 assert.equal(decidir(ticket({lead:true}),{extra:{respostas:[{...r,numero:TEL}]}})[0].acao,'avaliar');
 n.parameters.jsCode=cod;
});
test('motor: lead parado segue mesmo com os toques desligados',()=>{
 for(const on of [true,false]) assert.deepEqual(decidir(ticket(),{on}).map(x=>x.acao),['encaminhar']);
 assert.deepEqual(decidir(ticket({toques:0,aguardando_desde:atras(30)}),{on:false}),[]);
});
test('motor: regras publicadas em dezembro continuam valendo',()=>{
 const sem=[{chave:'topxcar-campo-grande-00000001'},{chave:'troia-veiculos-00000001'},{chave:'thiago-gorki-00000001'}]; // na última, só para número de teste
 for(const o of sem) assert.deepEqual(decidir(ticket(),{extra:o}),[]); // loja que pediu para ficar sem toques e sem encaminhar
 assert.equal(decidir(ticket({aguardando_desde:null}))[0].acao,'encaminhar'); // ninguém respondeu o cliente
 const ev=new Function('$input',no(motor,'Normalizar Mensagem').parameters.jsCode)({first:()=>({json:{query:{k:'loja-00000001'},body:{ticket:{id:7,contact:{name:'Ana'}},message:{key:{fromMe:true,remoteJidAlt:TEL+'@s.whatsapp.net'},message:{conversation:'oi'}}}}})})[0].json.e;
 assert.deepEqual([ev.ticketId,ev.numero,ev.nome,ev.deMim,ev.texto],['7',TEL,'Ana',true,'oi']);
});
test('fluxos: sem chave de loja, token ou senha no repositório',()=>{
 for(const w of [motor,envio,ferram,resumos]) assert.doesNotMatch(JSON.stringify(w),/eyJ[\w-]{10,}\.|Bearer [\w.-]{16,}|\bsk-[\w-]{16,}|[a-z]-[0-9a-f]{8}'/);
});
test('motor: encaminhamento que não chegou é refeito e depois avisa o gerente',()=>{
 assert.deepEqual(decidir(ticket({encaminhado_em:atras(5),encaminhar_tentativas:1})),[]);
 assert.equal(decidir(ticket({encaminhado_em:atras(11),encaminhar_tentativas:1}))[0].acao,'encaminhar');
 const a=decidir(ticket({encaminhado_em:atras(11),encaminhar_tentativas:3}));
 assert.equal(a[0].acao,'naoEncaminhou');
 assert.deepEqual(montar(a).map(x=>x.body.number),['1','2']); // todos os gerentes
 assert.deepEqual(decidir(ticket({encaminhado_em:atras(11),encaminhar_tentativas:3,alerta_falha_em:atras(1)})),[]);
 assert.deepEqual(decidir(ticket({encaminhado_em:atras(11),encaminhar_tentativas:1,lead:true})),[]);
});
test('motor: reserva no banco antes da IA; falha da IA não perde o lead',()=>{
 const vai=n=>motor.connections[n].main[0][0].node;
 assert.deepEqual(['Decidir Ações','Montar Reserva','Reservar','Só Reservadas'].map(vai),['Montar Reserva','Reservar','Só Reservadas','Precisa da IA?']);
 assert.equal(montar([{acao:'encaminhar',chave:'x',ticketId:1,ia:{erro:true}}])[0].tipo,'ext');
 const f=montar([{acao:'toque',chave:'x',ticketId:1,ia:{erro:true}}]);
 assert.equal(f.length,1);assert.equal(f[0].rpc,'lv_gestor_falhou');assert.equal(f[0].body.p.repetir,true);
});
test('envio: um lote por WhatsApp e só repete o que com certeza não saiu',()=>{
 assert.equal(no(motor,'Enviar por Loja').parameters.workflowId.value,envio.id);
 assert.equal(no(envio,'Enviar').parameters.options.batching.batch.batchInterval,1200);
 const f=new Function('$input','$',no(envio,'Separar Falhas').parameters.jsCode);
 const ped=[0,1,2,3].map(i=>({json:{ref:{ticketId:i}}}));
 const r=f({all:()=>[{json:{ok:1}},{json:{error:{message:'x',status:429}}},{json:{error:{message:'y',code:'ECONNABORTED'}}},{json:{error:{message:'z',httpCode:'502'}}}]},()=>({all:()=>ped})).map(x=>[x.json.p.ticketId,x.json.p.repetir]);
 assert.deepEqual(r,[[1,true],[2,false],[3,false]]);
});
test('ferramentas: fila do comercial que recusou vira alerta, não "deu certo"',()=>{
 const rodar=resp=>{const d={'Preparar Lead':{acao:'interna',ticketId:1,filaId:2,gerente:'1',alertas:{},alertaFalha:true},'Validar Lead':{nome:'Ana',tel:TEL,ticketId:1},'Passar para Fila':resp};
  return new Function('$',no(ferram,'Montar Avisos').parameters.jsCode)(n=>({isExecuted:n in d,first:()=>({json:d[n]})}))[0].json;};
 const ruim=rodar({error:{message:'recusado'}});
 assert.equal(ruim.registro.ok,false);assert.equal(ruim.registro.erro,'recusado');assert.match(ruim.envios[0].texto,/NÃO passou/);
 assert.equal(rodar({ok:true}).registro.ok,true);
});
test('resumos: loja sem IA fica de fora; dono com resumo detalhado não recebe o da noite',()=>{
 const loja=chave=>({chave,empresa:'x',config:{leadvox:{apiId:'a'},avisos:{dono:'9',gerente:'1',gerentes:[{fone:'1'},{fone:'2'}]}},segredos:{leadvoxToken:'t'}});
 const itens=new Function('$',no(resumos,'Uma Loja por Item').parameters.jsCode)(n=>n==='Lojas Ativas'?{all:()=>['troia-veiculos','topxcar-campo-grande','outra'].map(c=>({json:loja(c+'-00000001')}))}:{isExecuted:n==='Tipo noite'});
 assert.deepEqual(itens.map(x=>x.json.chave),['topxcar-campo-grande-00000001','outra-00000001']);
 const env=new Function('$','$input',no(resumos,'Montar Resumo').parameters.jsCode)(()=>({all:()=>itens}),{all:()=>itens.map(()=>({json:{data:'[]'}}))}).map(x=>x.json.numero);
 assert.deepEqual(env,['1','2','9','1','2']);
});
