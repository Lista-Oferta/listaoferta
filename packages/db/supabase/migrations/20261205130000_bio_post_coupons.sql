-- Post de cupons do Studio (os códigos ficam escondidos na arte): o link da bio leva para /cupons?post={id},
-- que mostra primeiro os mesmos cupons do post. Só posts de cupons publicados; só loja, código e título
-- (o código é revelado no site de qualquer jeito, pelo link de afiliado).
create or replace function public.bio_post_coupons(p_id uuid)
returns table (store_slug text, code text, title text)
language sql stable security definer
set search_path = public
as $$
  select c->'store'->>'slug', nullif(c->>'code', ''), c->>'title'
  from public.studio_posts p, jsonb_array_elements(coalesce(p.extra->'coupons', '[]'::jsonb)) c
  where p.id = p_id and p.kind = 'cupons' and p.status = 'publicado';
$$;
revoke execute on function public.bio_post_coupons(uuid) from public;
grant execute on function public.bio_post_coupons(uuid) to anon, authenticated, service_role;
