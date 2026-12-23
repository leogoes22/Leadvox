-- Gestor Auto: registro de cada lead que o motor enviou (para os avisos e os resumos do dono e do gerente).
-- Rodar no Supabase (SQL Editor) do painel LeadVox IA, depois de gestor_auto.sql. Seguro rodar de novo.

create table if not exists leadvox_private.gestor_leads(
 id bigserial primary key,
 chave text not null references leadvox_private.gestor_lojas(chave) on delete cascade,
 criado_em timestamptz not null default now(),
 origem text not null default 'ia',          -- ia (ferramenta da IA) | sem_resposta | suporte
 destino text not null default '',           -- autocerto | fila
 ok boolean not null default false,          -- o destino aceitou
 nome text not null default '',
 telefone text not null default '',
 veiculo text not null default '',
 ticket_id bigint,
 erro text not null default ''
);
create index if not exists gestor_leads_chave_data on leadvox_private.gestor_leads(chave, criado_em desc);
alter table leadvox_private.gestor_leads enable row level security;
revoke all on leadvox_private.gestor_leads from public, anon, authenticated;

create or replace function public.lv_gestor_registrar_lead(p_chave text, p_dados jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare v_id bigint;
begin
 insert into leadvox_private.gestor_leads(chave,origem,destino,ok,nome,telefone,veiculo,ticket_id,erro)
 values(p_chave,left(coalesce(p_dados->>'origem','ia'),20),left(coalesce(p_dados->>'destino',''),20),coalesce((p_dados->>'ok')::boolean,false),
  left(coalesce(p_dados->>'nome',''),120),left(regexp_replace(coalesce(p_dados->>'telefone',''),'\D','','g'),20),left(coalesce(p_dados->>'veiculo',''),200),
  nullif(regexp_replace(coalesce(p_dados->>'ticketId',''),'\D','','g'),'')::bigint,left(coalesce(p_dados->>'erro',''),300))
 returning id into v_id;
 return v_id;
end;$$;

-- leads de uma loja desde uma data (para os resumos)
create or replace function public.lv_gestor_leads_desde(p_chave text, p_desde timestamptz) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(g) order by g.criado_em),'[]'::jsonb) from leadvox_private.gestor_leads g where g.chave=p_chave and g.criado_em>=p_desde;
$$;

revoke all on function public.lv_gestor_registrar_lead(text,jsonb), public.lv_gestor_leads_desde(text,timestamptz) from public, anon, authenticated;
grant execute on function public.lv_gestor_registrar_lead(text,jsonb), public.lv_gestor_leads_desde(text,timestamptz) to service_role;

insert into leadvox_private.sql_aplicado(arquivo) values('gestor_auto_leads.sql') on conflict(arquivo) do nothing;
