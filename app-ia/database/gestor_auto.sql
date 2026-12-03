-- Gestor Auto (app global da nova LeadVox): a configuração de cada loja, ligada à empresa do ZPro que abriu o app.
-- Rodar no Supabase (SQL Editor) do painel LeadVox IA. Seguro rodar de novo.
-- Só o servidor do painel e o motor no n8n (service_role) leem e gravam; nenhum usuário do painel enxerga.

create schema if not exists leadvox_private;

create table if not exists leadvox_private.gestor_lojas(
 iss text not null,                         -- endereço do painel do ZPro, ex.: https://crm.leadvox.com.br
 tenant_id text not null,                   -- id da empresa no ZPro
 empresa text not null default '',          -- nome, só para mostrar
 chave text not null unique,                -- vai nos endereços das ferramentas da IA e do webhook (?k=)
 ativo boolean not null default true,
 config jsonb not null default '{}'::jsonb,  -- tudo o que a loja escolhe na tela
 segredos jsonb not null default '{}'::jsonb,-- senha do AutoCerto, token da API da LeadVox: nunca voltam para a tela
 criado_em timestamptz not null default now(),
 atualizado_em timestamptz not null default now(),
 primary key(iss,tenant_id)
);
alter table leadvox_private.gestor_lojas enable row level security;
revoke all on leadvox_private.gestor_lojas from public, anon, authenticated;

-- o que a tela pode ver: a configuração e quais segredos já foram salvos (sem o valor)
create or replace function leadvox_private.gestor_publico(l leadvox_private.gestor_lojas) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('chave',l.chave,'empresa',l.empresa,'ativo',l.ativo,'config',l.config,
  'salvos',(select coalesce(jsonb_agg(k),'[]'::jsonb) from jsonb_object_keys(l.segredos) k where coalesce(l.segredos->>k,'')<>''));
$$;

-- abre a loja (cria na primeira vez, com uma chave nova)
create or replace function public.lv_gestor_abrir(p_iss text, p_tenant text, p_empresa text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l leadvox_private.gestor_lojas; v_slug text;
begin
 if coalesce(p_iss,'')='' or coalesce(p_tenant,'')='' then return null; end if;
 select * into l from leadvox_private.gestor_lojas where iss=p_iss and tenant_id=p_tenant;
 if not found then
  v_slug:=trim(both '-' from left(regexp_replace(lower(translate(coalesce(p_empresa,''),'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn')),'[^a-z0-9]+','-','g'),24));
  if v_slug='' then v_slug:='loja'; end if;
  insert into leadvox_private.gestor_lojas(iss,tenant_id,empresa,chave)
   values(p_iss,p_tenant,left(coalesce(p_empresa,''),120),v_slug||'-'||substr(md5(gen_random_uuid()::text),1,8))
   returning * into l;
 elsif coalesce(p_empresa,'')<>'' and l.empresa<>left(p_empresa,120) then
  update leadvox_private.gestor_lojas set empresa=left(p_empresa,120) where iss=p_iss and tenant_id=p_tenant returning * into l;
 end if;
 return leadvox_private.gestor_publico(l);
end;$$;

create or replace function public.lv_gestor_salvar(p_iss text, p_tenant text, p_config jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l leadvox_private.gestor_lojas;
begin
 if jsonb_typeof(p_config)<>'object' or length(p_config::text)>60000 then raise exception 'config'; end if;
 update leadvox_private.gestor_lojas set config=p_config,atualizado_em=now() where iss=p_iss and tenant_id=p_tenant returning * into l;
 if not found then return null; end if;
 return leadvox_private.gestor_publico(l);
end;$$;

create or replace function public.lv_gestor_segredo(p_iss text, p_tenant text, p_nome text, p_valor text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_nome not in ('autocertoSenha','leadvoxToken') or length(coalesce(p_valor,''))>500 then raise exception 'segredo'; end if;
 update leadvox_private.gestor_lojas set segredos=segredos||jsonb_build_object(p_nome,coalesce(p_valor,'')),atualizado_em=now()
  where iss=p_iss and tenant_id=p_tenant;
 return found;
end;$$;

-- para o motor no n8n: a loja pela chave, com os segredos (o n8n usa a service_role)
create or replace function public.lv_gestor_por_chave(p_chave text) returns jsonb
language sql stable security definer set search_path='' as $$
 select to_jsonb(l) - 'criado_em' from leadvox_private.gestor_lojas l where l.chave=p_chave and l.ativo;
$$;

-- para as rotinas do n8n (follow-ups, resumos): todas as lojas ligadas
create or replace function public.lv_gestor_lojas_ativas() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(l) - 'criado_em'),'[]'::jsonb) from leadvox_private.gestor_lojas l where l.ativo;
$$;

revoke all on function public.lv_gestor_abrir(text,text,text), public.lv_gestor_salvar(text,text,jsonb),
 public.lv_gestor_segredo(text,text,text,text), public.lv_gestor_por_chave(text), public.lv_gestor_lojas_ativas()
 from public, anon, authenticated;
grant execute on function public.lv_gestor_abrir(text,text,text), public.lv_gestor_salvar(text,text,jsonb),
 public.lv_gestor_segredo(text,text,text,text), public.lv_gestor_por_chave(text), public.lv_gestor_lojas_ativas()
 to service_role;

insert into leadvox_private.sql_aplicado(arquivo) values('gestor_auto.sql') on conflict(arquivo) do nothing;
