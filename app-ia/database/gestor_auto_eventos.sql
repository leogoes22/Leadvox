-- Gestor Auto · motor de eventos
-- Recebe as mensagens do webhook de cada loja (fluxo gestor-eventos no n8n), guarda o estado de cada atendimento
-- e entrega ao motor (roda a cada minuto) os atendimentos que pedem ação: toque sem resposta, encaminhar lead parado,
-- cliente esperando vendedor e retorno do dia seguinte. Só o service_role chama.

create table if not exists leadvox_private.gestor_tickets(
 chave text not null references leadvox_private.gestor_lojas(chave) on delete cascade,
 ticket_id bigint not null,
 numero text not null default '',
 nome text not null default '',
 fila_id bigint,
 user_id bigint,
 cli_primeiro_em timestamptz,
 cli_ultimo_em timestamptz,
 loja_ultimo_em timestamptz,
 aguardando_desde timestamptz,           -- loja falou por último e o cliente não respondeu desde então
 msgs jsonb not null default '[]'::jsonb, -- últimas 16 mensagens {d:'c'|'l', t, em}
 toques int not null default 0,
 encaminhado_em timestamptz,             -- lead parado já seguiu para o destino
 alerta_espera_em timestamptz,
 criado_em timestamptz not null default now(),
 atualizado_em timestamptz not null default now(),
 primary key(chave,ticket_id)
);
create index if not exists gestor_tickets_atual on leadvox_private.gestor_tickets(atualizado_em);
create index if not exists gestor_tickets_numero on leadvox_private.gestor_tickets(chave,numero);
alter table leadvox_private.gestor_tickets enable row level security;

create table if not exists leadvox_private.gestor_retornos(
 id bigserial primary key,
 chave text not null references leadvox_private.gestor_lojas(chave) on delete cascade,
 lead_id bigint unique,
 numero text not null,
 nome text not null default '',
 veiculo text not null default '',
 enviado_em timestamptz not null default now(),
 resposta text,
 respondeu_em timestamptz,
 ticket_resposta bigint,
 status text not null default 'enviado'  -- enviado | respondeu | ok | suporte
);
alter table leadvox_private.gestor_retornos enable row level security;

create table if not exists leadvox_private.gestor_eventos(
 id bigserial primary key,
 chave text not null,
 recebido_em timestamptz not null default now(),
 evento jsonb not null
);
alter table leadvox_private.gestor_eventos enable row level security;

-- uma mensagem do webhook, já normalizada pelo n8n: {ticketId, numero, nome, deMim, texto, filaId, userId, bruto}
create or replace function public.lv_gestor_evento(p_chave text, p_e jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_t bigint:=nullif(p_e->>'ticketId','')::bigint; v_mim boolean:=coalesce((p_e->>'deMim')::boolean,false);
 v_txt text:=left(coalesce(p_e->>'texto',''),600); v_num text:=regexp_replace(coalesce(p_e->>'numero',''),'\D','','g'); r leadvox_private.gestor_tickets;
begin
 if not exists(select 1 from leadvox_private.gestor_lojas where chave=p_chave and ativo) then return null; end if;
 insert into leadvox_private.gestor_eventos(chave,evento) values(p_chave,coalesce(p_e->'bruto',p_e));
 delete from leadvox_private.gestor_eventos where recebido_em<now()-interval '3 days';
 if v_t is null then return jsonb_build_object('ok',false); end if;
 insert into leadvox_private.gestor_tickets(chave,ticket_id,numero,nome) values(p_chave,v_t,v_num,left(coalesce(p_e->>'nome',''),120))
  on conflict(chave,ticket_id) do nothing;
 update leadvox_private.gestor_tickets t set
  numero=case when v_num<>'' then v_num else t.numero end,
  nome=case when coalesce(p_e->>'nome','')<>'' and not v_mim then left(p_e->>'nome',120) else t.nome end,
  fila_id=coalesce(nullif(p_e->>'filaId','')::bigint,t.fila_id),
  user_id=case when p_e ? 'userId' then nullif(p_e->>'userId','')::bigint else t.user_id end,
  cli_primeiro_em=case when not v_mim then coalesce(t.cli_primeiro_em,now()) else t.cli_primeiro_em end,
  cli_ultimo_em=case when not v_mim then now() else t.cli_ultimo_em end,
  loja_ultimo_em=case when v_mim then now() else t.loja_ultimo_em end,
  aguardando_desde=case when not v_mim then null when t.aguardando_desde is null then now() else t.aguardando_desde end,
  toques=case when not v_mim then 0 else t.toques end,
  msgs=(select coalesce(jsonb_agg(x order by o),'[]'::jsonb) from (
         select x,o from jsonb_array_elements(t.msgs||jsonb_build_array(jsonb_build_object('d',case when v_mim then 'l' else 'c' end,'t',v_txt,'em',now()))) with ordinality a(x,o)
         order by o desc limit 16) z),
  atualizado_em=now()
 where t.chave=p_chave and t.ticket_id=v_t returning * into r;
 -- cliente respondendo a um retorno do dia seguinte
 if not v_mim and v_num<>'' then
  update leadvox_private.gestor_retornos g set status='respondeu',resposta=left(v_txt,600),respondeu_em=now(),ticket_resposta=v_t
   where g.id=(select id from leadvox_private.gestor_retornos where chave=p_chave and numero=v_num and status='enviado'
               and enviado_em>now()-interval '48 hours' order by enviado_em desc limit 1);
 end if;
 return jsonb_build_object('ok',true,'ticket',v_t);
end;$$;

-- tudo que o motor precisa olhar agora, por loja
create or replace function public.lv_gestor_motor() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'chave',l.chave,'empresa',l.empresa,'config',l.config,'apiToken',l.segredos->>'leadvoxToken',
  'tickets',(select coalesce(jsonb_agg(to_jsonb(t)-'criado_em'||jsonb_build_object('lead',exists(select 1 from leadvox_private.gestor_leads g where g.chave=l.chave and g.ticket_id=t.ticket_id))),'[]'::jsonb)
             from leadvox_private.gestor_tickets t where t.chave=l.chave and t.atualizado_em>now()-interval '30 hours'),
  'retornar',(select coalesce(jsonb_agg(to_jsonb(g)),'[]'::jsonb) from leadvox_private.gestor_leads g
             where g.chave=l.chave and g.ok and g.origem in ('ia','sem_resposta') and g.telefone<>''
               and g.criado_em between now()-interval '72 hours' and date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
               and not exists(select 1 from leadvox_private.gestor_retornos r where r.lead_id=g.id)
               and not exists(select 1 from leadvox_private.gestor_retornos r where r.chave=l.chave and r.numero=g.telefone and r.enviado_em>now()-interval '7 days')),
  'respostas',(select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) from leadvox_private.gestor_retornos r where r.chave=l.chave and r.status='respondeu')
 )),'[]'::jsonb) from leadvox_private.gestor_lojas l where l.ativo;
$$;

-- o motor registra o que fez: toque | encaminhado | alerta_espera
create or replace function public.lv_gestor_marcar(p_chave text, p_ticket bigint, p_acao text) returns void
language sql security definer set search_path='' as $$
 update leadvox_private.gestor_tickets set
  toques=toques+case when p_acao='toque' then 1 else 0 end,
  encaminhado_em=case when p_acao='encaminhado' then now() else encaminhado_em end,
  alerta_espera_em=case when p_acao='alerta_espera' then now() else alerta_espera_em end
 where chave=p_chave and ticket_id=p_ticket;
$$;

create or replace function public.lv_gestor_retorno(p_chave text, p_dados jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_dados ? 'leadId' then
  insert into leadvox_private.gestor_retornos(chave,lead_id,numero,nome,veiculo)
   values(p_chave,(p_dados->>'leadId')::bigint,regexp_replace(p_dados->>'numero','\D','','g'),left(coalesce(p_dados->>'nome',''),120),left(coalesce(p_dados->>'veiculo',''),200))
   on conflict(lead_id) do nothing;
 else
  update leadvox_private.gestor_retornos set status=p_dados->>'status' where chave=p_chave and id=(p_dados->>'id')::bigint and p_dados->>'status' in ('ok','suporte');
 end if;
end;$$;

revoke all on function public.lv_gestor_evento(text,jsonb), public.lv_gestor_motor(), public.lv_gestor_marcar(text,bigint,text), public.lv_gestor_retorno(text,jsonb)
 from public, anon, authenticated;
grant execute on function public.lv_gestor_evento(text,jsonb), public.lv_gestor_motor(), public.lv_gestor_marcar(text,bigint,text), public.lv_gestor_retorno(text,jsonb)
 to service_role;

insert into leadvox_private.sql_aplicado(arquivo) values('gestor_auto_eventos.sql') on conflict(arquivo) do nothing;
