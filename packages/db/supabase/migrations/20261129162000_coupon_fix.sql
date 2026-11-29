-- Corrige cupons em que a compra mínima foi lida como desconto ("Frete grátis acima de R$ 299,90")
update public.coupons
set discount_type = 'free_shipping', discount_value = null
where discount_type = 'fixed'
  and lower(title || ' ' || coalesce(description, '')) ~ 'frete gr[aá]tis'
  and discount_value >= coalesce(public.coupon_min_purchase(title, description, min_purchase), 0) * 0.9;

-- Nota: desconto "fixo" maior ou igual à compra mínima não é desconto real
create or replace function public.coupon_score(p_type public.discount_type, p_value numeric, p_title text, p_description text,
                                                p_min numeric, p_code text, p_tier int) returns numeric
language sql immutable
as $$
  with m as (select public.coupon_min_purchase(p_title, p_description, p_min) as minp)
  select
      (case p_type
         when 'percent' then least(coalesce(p_value, 0), 40)
         when 'fixed' then case
           when m.minp > 0 and coalesce(p_value, 0) >= m.minp * 0.9 then 6
           when m.minp > 0 then least(40, coalesce(p_value, 0) / m.minp * 100)
           else least(25, coalesce(p_value, 0) / 5) end
         when 'free_shipping' then 8
         else 6 end)
    + coalesce(p_tier, 1) * 12
    + case when coalesce(p_code, '') <> '' then 4 else 0 end
    - case when m.minp > 1000 then 15 when m.minp > 400 then 6 else 0 end
    - case when lower(coalesce(p_title, '')) ~ 'primeira compra' then 3 else 0 end
    - case when coalesce(p_tier, 1) = 0 then 100 else 0 end
  from m
$$;

select public.refresh_home_curation();
