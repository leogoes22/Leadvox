-- Gestor Auto · reserva de ações e fila de envio por loja (para muitas lojas ao mesmo tempo)
-- Rodar no Supabase (SQL Editor) depois de gestor_auto_eventos.sql e ANTES de importar o fluxo do motor. Seguro rodar de novo.
-- • Reserva: o motor anota a ação ANTES de chamar a IA. Se dois ciclos se cruzarem, só um fica com ela, e nada se repete.
-- • Vaga: cada WhatsApp de loja tem a própria fila (1,2 s entre mensagens); uma loja cheia não atrasa as outras.
-- • Falha: o que não saiu fica registrado e volta para nova tentativa, com limite. Só o service_role chama.

alter table leadvox_private.gestor_tickets add column if not exists encaminhar_tentativas int not null default 0;
alter table leadvox_private.gestor_tickets add column if not exists alerta_falha_em timestamptz;
alter table leadvox_private.gestor_retornos add column if not exists avaliando_em timestamptz;

create table if not exists leadvox_private.gestor_vagas(
 conta text primary key,                    -- ID da API da loja (um WhatsApp)
 livre_em timestamptz not null default now()
);
alter table leadvox_private.gestor_vagas enable row level security;

create table if not exists leadvox_private.gestor_falhas(
 id bigserial primary key,
 chave text not null,
 acao text not null,
 alvo text not null default '',             -- atendimento, lead ou retorno
 motivo text not null default '',
 criado_em timestamptz not null default now()
);
create index if not exists gestor_falhas_alvo on leadvox_private.gestor_falhas(chave,acao,alvo,criado_em);
alter table leadvox_private.gestor_falhas enable row level security;
revoke all on leadvox_private.gestor_vagas, leadvox_private.gestor_falhas from public, anon, authenticated;

-- recebe as ações do ciclo e devolve só os índices (i) das que este ciclo pode executar
create or replace function public.lv_gestor_reservar(p_acoes jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare x jsonb; v_n int; v_ok jsonb:='[]'::jsonb; v_num text;
begin
 -- um ciclo por vez reserva; o seguinte espera e já enxerga o que o primeiro anotou
 perform pg_advisory_xact_lock(hashtext('lv_gestor_reservar'));
 for x in select e from jsonb_array_elements(coalesce(p_acoes,'[]'::jsonb)) e loop
  v_n:=0;
  -- falhou há pouco: espera 10 min, para as 3 tentativas não se gastarem todas numa queda curta da IA ou da API
  continue when exists(select 1 from leadvox_private.gestor_falhas f
   where f.chave=x->>'chave' and f.acao=x->>'acao' and f.criado_em>now()-interval '10 minutes'
     and f.alvo=coalesce(nullif(x->>'leadId',''),nullif(x->>'retornoId',''),x->>'ticketId',''));
  case x->>'acao'
  when 'toque' then
   update leadvox_private.gestor_tickets set toques=toques+1
    where chave=x->>'chave' and ticket_id=(x->>'ticketId')::bigint and toques=(x->>'toques')::int
      and coalesce(aguardando_desde,cli_ultimo_em)<now()-interval '1 minute' and encaminhado_em is null;
   get diagnostics v_n=row_count;
  when 'encaminhar' then
   -- encaminhado e sem registro do lead depois de 10 min = não chegou: tenta de novo, até 3 vezes
   update leadvox_private.gestor_tickets t set encaminhado_em=now(),encaminhar_tentativas=t.encaminhar_tentativas+1
    where t.chave=x->>'chave' and t.ticket_id=(x->>'ticketId')::bigint and coalesce(t.aguardando_desde,t.cli_ultimo_em)<now()-interval '4 minutes' -- o menor prazo é 5 min
      and t.encaminhar_tentativas<3 and (t.encaminhado_em is null or t.encaminhado_em<now()-interval '10 minutes')
      and not exists(select 1 from leadvox_private.gestor_leads g where g.chave=t.chave and g.ticket_id=t.ticket_id);
   get diagnostics v_n=row_count;
  when 'naoEncaminhou' then
   update leadvox_private.gestor_tickets set alerta_falha_em=now()
    where chave=x->>'chave' and ticket_id=(x->>'ticketId')::bigint and alerta_falha_em is null;
   get diagnostics v_n=row_count;
  when 'esperando' then
   update leadvox_private.gestor_tickets set alerta_espera_em=now()
    where chave=x->>'chave' and ticket_id=(x->>'ticketId')::bigint and (alerta_espera_em is null or alerta_espera_em<cli_ultimo_em);
   get diagnostics v_n=row_count;
  when 'retorno' then
   v_num:=regexp_replace(coalesce(x->>'numero',''),'\D','','g');
   insert into leadvox_private.gestor_retornos(chave,lead_id,numero,nome,veiculo)
    select x->>'chave',(x->>'leadId')::bigint,v_num,left(coalesce(x->>'nome',''),120),left(coalesce(x->>'veiculo',''),200)
     where not exists(select 1 from leadvox_private.gestor_retornos r where r.chave=x->>'chave' and r.numero=v_num and r.enviado_em>now()-interval '7 days')
    on conflict(lead_id) do nothing;
   get diagnostics v_n=row_count;
  when 'avaliar' then
   update leadvox_private.gestor_retornos set avaliando_em=now()
    where chave=x->>'chave' and id=(x->>'retornoId')::bigint and status='respondeu'
      and (avaliando_em is null or avaliando_em<now()-interval '10 minutes');
   get diagnostics v_n=row_count;
  else null;
  end case;
  if v_n>0 then v_ok:=v_ok||jsonb_build_array((x->>'i')::int); end if;
 end loop;
 return jsonb_build_object('ok',v_ok);
end;$$;

-- p_lotes: [{conta, n}] = quantas mensagens cada WhatsApp vai mandar. Devolve quantos segundos cada um espera pela vez.
create or replace function public.lv_gestor_vaga(p_lotes jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r record; v_livre timestamptz; v_dura interval; v_out jsonb:='{}'::jsonb;
begin
 for r in select e->>'conta' conta,sum((e->>'n')::int) n from jsonb_array_elements(coalesce(p_lotes,'[]'::jsonb)) e group by 1 order by 1 loop
  v_dura:=r.n*interval '1.2 seconds'+interval '1 second'; -- 1 s de folga entre um lote e o próximo
  insert into leadvox_private.gestor_vagas as v(conta,livre_em) values(r.conta,clock_timestamp()+v_dura)
   on conflict(conta) do update set livre_em=greatest(v.livre_em,clock_timestamp())+v_dura
   returning livre_em into v_livre;
  v_out:=v_out||jsonb_build_object(r.conta,greatest(0,round(extract(epoch from v_livre-v_dura-clock_timestamp())::numeric,1)));
 end loop;
 return jsonb_build_object('espera',v_out);
end;$$;

-- p: {chave, acao, ticketId|leadId|retornoId, motivo, repetir}. repetir=true só quando é certo que a mensagem não saiu.
-- Devolve a ação para nova tentativa (10 min depois), até 3 falhas em 24 h (encaminhar volta sozinho pela regra dos 10 min).
create or replace function public.lv_gestor_falhou(p jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare v_alvo text:=coalesce(nullif(p->>'leadId',''),nullif(p->>'retornoId',''),p->>'ticketId',''); v_n int;
begin
 insert into leadvox_private.gestor_falhas(chave,acao,alvo,motivo) values(p->>'chave',p->>'acao',v_alvo,left(coalesce(p->>'motivo',''),300));
 delete from leadvox_private.gestor_falhas where criado_em<now()-interval '30 days';
 select count(*) into v_n from leadvox_private.gestor_falhas
  where chave=p->>'chave' and acao=p->>'acao' and alvo=v_alvo and criado_em>now()-interval '24 hours';
 if coalesce((p->>'repetir')::boolean,false) is not true or v_n>=3 then return; end if;
 case p->>'acao'
 when 'toque' then update leadvox_private.gestor_tickets set toques=greatest(0,toques-1) where chave=p->>'chave' and ticket_id=v_alvo::bigint;
 when 'esperando' then update leadvox_private.gestor_tickets set alerta_espera_em=null where chave=p->>'chave' and ticket_id=v_alvo::bigint;
 when 'naoEncaminhou' then update leadvox_private.gestor_tickets set alerta_falha_em=null where chave=p->>'chave' and ticket_id=v_alvo::bigint;
 when 'retorno' then delete from leadvox_private.gestor_retornos where chave=p->>'chave' and lead_id=v_alvo::bigint and status='enviado';
 when 'avaliar' then update leadvox_private.gestor_retornos set avaliando_em=null where chave=p->>'chave' and id=v_alvo::bigint and status='respondeu';
 else null;
 end case;
end;$$;

revoke all on function public.lv_gestor_reservar(jsonb), public.lv_gestor_vaga(jsonb), public.lv_gestor_falhou(jsonb) from public, anon, authenticated;
grant execute on function public.lv_gestor_reservar(jsonb), public.lv_gestor_vaga(jsonb), public.lv_gestor_falhou(jsonb) to service_role;

insert into leadvox_private.sql_aplicado(arquivo) values('gestor_auto_fila.sql') on conflict(arquivo) do nothing;
