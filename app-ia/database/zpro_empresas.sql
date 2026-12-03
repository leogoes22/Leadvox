-- Entrada pela nova LeadVox (ZPro) sem login: liga cada empresa do ZPro à empresa dela aqui, e diz quem entra como dono da plataforma.
-- Rodar no Supabase (SQL Editor), depois de organizations.sql e controle.sql. Seguro rodar de novo.
-- Só o servidor do painel (service_role) lê estas tabelas; nenhum usuário do painel enxerga.

create table if not exists leadvox_private.zpro_empresas(
 iss text not null,                       -- endereço do painel do ZPro, ex.: https://crm.leadvox.com.br
 tenant_id text not null,                 -- id da empresa no ZPro
 organization_id uuid not null references public.lv_organizations(id) on delete cascade,
 email text not null,                     -- login (dono) desta empresa aqui; quem abre pelo ZPro entra como ele
 criado_em timestamptz not null default now(),
 primary key(iss,tenant_id)
);

-- Quem, no ZPro, entra como dono da plataforma (Painel LeadVox). Preencher só depois de ver uma ficha real.
create table if not exists leadvox_private.zpro_plataforma(
 iss text not null,
 tenant_id text not null,
 zpro_user_id text not null,
 email text not null,                     -- login de dono da plataforma (platform_admins)
 criado_em timestamptz not null default now(),
 primary key(iss,tenant_id,zpro_user_id)
);

alter table leadvox_private.zpro_empresas enable row level security;
alter table leadvox_private.zpro_plataforma enable row level security;
revoke all on leadvox_private.zpro_empresas, leadvox_private.zpro_plataforma from public, anon, authenticated;

-- O servidor pergunta "quem é esta pessoa aqui?" e recebe só o e-mail do login (ou nada).
create or replace function public.lv_zpro_resolver(p_iss text, p_tenant text, p_user text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_email text; v_tipo text;
begin
 if coalesce(p_iss,'')='' or coalesce(p_tenant,'')='' or coalesce(p_user,'')='' then return null; end if;
 select email into v_email from leadvox_private.zpro_plataforma where iss=p_iss and tenant_id=p_tenant and zpro_user_id=p_user;
 if v_email is not null then v_tipo:='plataforma';
 else
  select email into v_email from leadvox_private.zpro_empresas where iss=p_iss and tenant_id=p_tenant;
  if v_email is not null then v_tipo:='empresa'; end if;
 end if;
 if v_email is null then return null; end if;
 return jsonb_build_object('email',v_email,'tipo',v_tipo);
end;$$;
revoke all on function public.lv_zpro_resolver(text,text,text) from public, anon, authenticated;
grant execute on function public.lv_zpro_resolver(text,text,text) to service_role;

-- Atalho para o onboarding: liga a empresa do ZPro à empresa daqui usando o dono dela.
-- Exemplo:  select leadvox_private.zpro_vincular('https://crm.leadvox.com.br','<id da empresa no ZPro>','<id da empresa aqui>');
create or replace function leadvox_private.zpro_vincular(p_iss text, p_tenant text, p_org uuid) returns text
language plpgsql security definer set search_path='' as $$
declare v_email text;
begin
 select u.email into v_email from public.lv_memberships m join auth.users u on u.id=m.user_id
  where m.organization_id=p_org and m.role='owner' order by u.created_at limit 1;
 if v_email is null then raise exception 'empresa sem dono'; end if;
 insert into leadvox_private.zpro_empresas(iss,tenant_id,organization_id,email) values(p_iss,p_tenant,p_org,lower(v_email))
  on conflict(iss,tenant_id) do update set organization_id=excluded.organization_id,email=excluded.email;
 return lower(v_email);
end;$$;
revoke all on function leadvox_private.zpro_vincular(text,text,uuid) from public, anon, authenticated;

