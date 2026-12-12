-- "Para eles": aparador só de pelos/barba (não o móvel) e sem LEGO (fica em "Para as crianças").
update public.home_sections
set hit_terms = array(select case when h like '%barbeador%' then '\m(barbeador|aparador de (pelos|barba)|maquina de cortar cabelo|cortador de cabelo)\M' else h end from unnest(hit_terms) h),
    exclude_terms = exclude_terms || '{lego}'::text[]
where key = 'natal-eles';
