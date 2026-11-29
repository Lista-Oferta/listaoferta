-- Peso das lojas (tier) por nome: vale também para lojas que entrarem depois (Awin, Rakuten...).
-- Edite em Supabase → Table Editor → store_tiers (3 = grande/renomada, 2 = conhecida, 0 = fora da home).
create table if not exists public.store_tiers (
  store_key text primary key,   -- norm_key(nome da loja)
  tier      int not null
);
alter table public.store_tiers enable row level security;

insert into public.store_tiers (store_key, tier)
select public.norm_key(n), 3 from unnest(array[
  'adidas','nike','puma','samsung','motorola','xiaomi brasil','apple','lenovo','dell','acer','lg','philips','walita','philips walita',
  'electrolux','electrolux brasil','brastemp','consul','kabum','fastshop','fast shop','carrefour','centauro','netshoes','dafiti','natura',
  'o boticario','boticario','eudora','avon','avon brazil','sephora','beleza na web','magalu','magazine luiza','amazon','mercado livre',
  'americanas','casas bahia','shopee','shopee especial','aliexpress','shein','farfetch','decathlon','renner','c&a','riachuelo',
  'leroy merlin','petz','cobasi','petlove','drogasil','drogaraia','droga raia','drogaria sao paulo','drogaria pacheco','pague menos',
  'malwee','hering','ciahering','cia hering','arezzo','schutz','vivara','pandora','under armour','asics','mizuno','olympikus','havaianas',
  'new balance','converse','fila','umbro','reserva','dudalina','osklen','farm rio','zattini','tramontina','mondial','britania','philco',
  'multilaser','positivo','intelbras','dyson','irobot','jbl','sony','tcl','midea','midea store','nespresso','evino','wine','grand cru',
  'polishop','mobly','madeira madeira','loja iplace','iplace','infinix','asus','dji drones','toshiba','avell','nuuvem','webcontinental',
  'web continental','rakuten kobo brazil','kobo','chicco','madesa','loja madesa','tok&stok','camicado','loccitane','mac cosmeticos'
]) as n
on conflict (store_key) do update set tier = excluded.tier;

insert into public.store_tiers (store_key, tier)
select public.norm_key(n), 2 from unnest(array[
  'morena rosa','up kids','livrarias curitiba','iodice','colorstone','brinox','coza','soulier','lauri esporte','kidy calcados','rovitex',
  'drogasmil','drogaria rosario','moveis carraro','kappesberg','multimoveis','toymania','candide','funko','shopinfo','pcyes','amakha paris',
  'aeropostale brasil','camisaria colombo','esbelt','liquido','maria valentina','zinco','casa das aliancas','oticas foto paulo','moto br',
  'clovis calcados','carraro','nutribullet','hunter fan','atlas','dako','gazin','angeloni','catran','sofa na caixa','continental brasil',
  'perfumaria sumire','salon line','sallve','giuliana flores','world tennis','live!','lelis','farm','pulse sound','casa inteligente','hype games',
  'trocafone','dakota','fila br','loungerie','insider store'
]) as n
on conflict (store_key) do nothing;

create or replace function public.stores_apply_tier() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.tier := coalesce((select t.tier from public.store_tiers t where t.store_key = public.norm_key(new.name)), new.tier, 1);
  return new;
end $$;

drop trigger if exists stores_apply_tier on public.stores;
create trigger stores_apply_tier
  before insert or update of name on public.stores
  for each row execute function public.stores_apply_tier();

-- Aplica às lojas atuais
update public.stores s set tier = t.tier
from public.store_tiers t
where t.store_key = public.norm_key(s.name) and s.tier is distinct from t.tier;
