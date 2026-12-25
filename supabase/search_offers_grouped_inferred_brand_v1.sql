-- Additive brand search including separately inferred, corroborated brand hints.
-- The selected brand pattern is positional, quoted and filtered before ranking/grouping.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';

CREATE FUNCTION public.search_offers_grouped_inferred_brand_v1(
  p_tokens text[], p_brand_tokens text[], p_exact_pattern text,
  p_brand text, p_in_stock boolean, p_priced boolean,
  p_name_priority text, p_offset integer, p_limit integer, p_patterns text[], p_hints text[], p_include_conditional boolean, p_group_key text
) RETURNS TABLE(group_key text, offer_count bigint, offer jsonb)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
DECLARE
  token text;
  where_sql text := 'TRUE';
  relevance_sql text := '0';
  key_sql text := $key$CASE
    WHEN nullif(btrim(v.pn),'') IS NOT NULL
      AND lower(btrim(v.pn)) NOT IN ('0','-','—','?','n/a','na','none','null','unknown','нет','не указан','без артикула','не определён','не определен')
      AND lower(btrim(v.pn)) <> lower(btrim(coalesce(v.brand,'')))
    THEN 'pn:' || lower(btrim(v.pn)) ELSE 'id:' || v.id::text END$key$;
  -- Only fields already displayed by the existing search UI; the view retains
  -- its caller-specific supplier masking. No raw prices or supplier IDs.
  offer_sql text := $offer$jsonb_build_object('id',v.id,'brand',v.brand,'pn',v.pn,'name',v.name,'qty',v.qty,
    'price_byn',v.price_byn,'last_upload_at',v.last_upload_at,'pricelist_name',
    CASE WHEN public.can_view_supplier_data() THEN v.pricelist_name ELSE NULL END)$offer$;
  pattern text;
  hint text;
  hint_sql text := '';
BEGIN
  -- Public endpoint: every value is quoted by format(%L), never concatenated
  -- as SQL syntax, and the page size / input sizes are bounded.
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 51
     OR p_offset IS NULL OR p_offset < 0 OR p_offset > 1000000
     OR coalesce(cardinality(p_tokens),0) > 64
     OR coalesce(cardinality(p_brand_tokens),0) > 64
     OR coalesce(cardinality(p_patterns),0) > 24
     OR coalesce(cardinality(p_hints),0) > 64
     OR coalesce(length(p_exact_pattern),0) > 512
     OR coalesce(length(p_brand),0) > 512
     OR coalesce(length(p_name_priority),0) > 512
     OR coalesce(length(p_group_key),0) > 512 THEN
    RAISE EXCEPTION 'Invalid search parameters' USING ERRCODE = '22023';
  END IF;

  IF p_exact_pattern IS NOT NULL THEN
    where_sql := where_sql || format(' AND v.pn ~* %L', p_exact_pattern);
  ELSE
    FOREACH token IN ARRAY coalesce(p_tokens, ARRAY[]::text[]) LOOP
      IF token IS NULL OR length(token)>128 OR token !~ '^[A-Za-zА-Яа-яЁё0-9]+$' THEN
        RAISE EXCEPTION 'Invalid search term' USING ERRCODE = '22023';
      END IF;
      pattern := '%' || token || '%';
      IF token = ANY(coalesce(p_brand_tokens, ARRAY[]::text[])) THEN
        where_sql := where_sql || format(' AND (v.pn ILIKE %L OR v.name ILIKE %L OR v.brand ILIKE %L)', pattern, pattern, pattern);
      ELSE
        where_sql := where_sql || format(' AND (v.pn ILIKE %L OR v.name ILIKE %L)', pattern, pattern);
      END IF;
    END LOOP;
  END IF;

  IF p_exact_pattern IS NULL THEN
    -- An index-friendly literal prefilter for a standalone capacity. The
    -- regex below remains the authoritative numeric/suffix boundary check.
    FOREACH hint IN ARRAY coalesce(p_hints, ARRAY[]::text[]) LOOP
      IF hint IS NULL OR length(hint)<1 OR length(hint)>64 THEN
        RAISE EXCEPTION 'Invalid capacity hint' USING ERRCODE = '22023';
      END IF;
      IF hint_sql <> '' THEN hint_sql := hint_sql || ' OR '; END IF;
      hint_sql := hint_sql || format('(v.pn ILIKE %L OR v.name ILIKE %L)', '%'||hint||'%', '%'||hint||'%');
    END LOOP;
    IF hint_sql <> '' THEN where_sql := where_sql || ' AND (' || hint_sql || ')'; END IF;
    FOREACH pattern IN ARRAY coalesce(p_patterns, ARRAY[]::text[]) LOOP
      IF pattern IS NULL OR length(pattern)<1 OR length(pattern)>512 THEN
        RAISE EXCEPTION 'Invalid search pattern' USING ERRCODE = '22023';
      END IF;
      where_sql := where_sql || format(' AND (v.pn ~* %L OR v.name ~* %L)', pattern, pattern);
    END LOOP;
  END IF;
  IF coalesce(cardinality(p_tokens),0)=0 AND coalesce(cardinality(p_patterns),0)=0 AND p_exact_pattern IS NULL AND p_brand IS NULL THEN
    RETURN;
  END IF;
  IF p_brand IS NOT NULL THEN
    where_sql := where_sql || format(' AND (v.brand ~* %L OR v.id IN (SELECT offer_id FROM public.infer_placeholder_brand_filter_v1(%L)))', p_brand, p_brand);
  END IF;
  IF p_priced IS TRUE THEN
    where_sql := where_sql || ' AND v.price_byn > 0';
  END IF;
  IF p_in_stock IS TRUE THEN
    where_sql := where_sql || format(' AND v.qty ~* %L', CASE WHEN p_include_conditional IS TRUE THEN '(^[[:space:]]*(есть|в[[:space:]]+наличии|in[[:space:]]+stock|>[[:space:]]*0+([.,]0+)?|([>≥]=?[[:space:]]*)?(0*[1-9][0-9]*([.,][0-9]+)?|0+[.,]0*[1-9][0-9]*)[[:space:]]*[+*]*)[[:space:]]*$|^[[:space:]]*([+]{1,4}|[*]{1,4}|мало|средне|много|[<≤]=?[[:space:]]*(0*[1-9][0-9]*([.,][0-9]+)?|0+[.,]0*[1-9][0-9]*)|[1-9][0-9]{0,2}([[:space:]][0-9]{3})+([.,][0-9]+)?)[[:space:]]*$)' ELSE '^[[:space:]]*(есть|в[[:space:]]+наличии|in[[:space:]]+stock|>[[:space:]]*0+([.,]0+)?|([>≥]=?[[:space:]]*)?(0*[1-9][0-9]*([.,][0-9]+)?|0+[.,]0*[1-9][0-9]*)[[:space:]]*[+*]*)[[:space:]]*$' END);
  END IF;
  IF p_name_priority IS NOT NULL AND p_exact_pattern IS NULL THEN
    relevance_sql := format('CASE WHEN v.name ~* %L THEN 0 ELSE 1 END', p_name_priority);
  END IF;

  IF p_group_key IS NOT NULL THEN
    IF left(p_group_key,3) <> 'pn:' OR length(p_group_key)<=3 THEN
      RAISE EXCEPTION 'Invalid group key' USING ERRCODE = '22023';
    END IF;
    -- Apply the identical query and filters to the expanded rows. The exact
    -- normalized PN predicate can use the existing lower(trim(pn)) index.
    where_sql := where_sql || format(' AND lower(btrim(v.pn)) = %L AND (%s) = %L', substr(p_group_key,4), key_sql,p_group_key);
    RETURN QUERY EXECUTE 'SELECT (' || key_sql || ')::text, count(*) OVER (), ' || offer_sql ||
      ' FROM public.offers_view v WHERE ' || where_sql ||
      ' ORDER BY CASE WHEN v.price_byn>0 THEN 0 ELSE 1 END,v.price_byn ASC NULLS LAST,v.id ASC LIMIT $1 OFFSET $2'
      USING p_limit,p_offset;
    RETURN;
  END IF;

  -- Group before pagination. Calculate ranks on small columns, then fetch the
  -- selected offer's display fields only for the final page. A quote/zero
  -- price never wins over a real positive price for the same PN.
  RETURN QUERY EXECUTE 'WITH matched AS MATERIALIZED (
      SELECT v.id, (' || key_sql || ')::text AS gkey, v.price_byn,
        CASE WHEN v.price_byn>0 THEN 0 ELSE 1 END AS price_rank, (' || relevance_sql || ') AS rel
      FROM public.offers_view v WHERE ' || where_sql || '
    ), ranked AS (
      SELECT id,gkey,price_byn,price_rank,
        row_number() OVER (PARTITION BY gkey ORDER BY price_rank,price_byn ASC NULLS LAST,id ASC) AS rn,
        count(*) OVER (PARTITION BY gkey) AS n,
        min(rel) OVER (PARTITION BY gkey) AS group_rel
      FROM matched
    ), page AS MATERIALIZED (
      SELECT id,gkey,n,price_byn,price_rank,group_rel FROM ranked WHERE rn=1
      ORDER BY price_rank,group_rel,price_byn ASC NULLS LAST,id ASC LIMIT $1 OFFSET $2
    ) SELECT p.gkey,p.n,' || offer_sql || '
      FROM page p JOIN public.offers_view v ON v.id=p.id
      ORDER BY p.price_rank,p.group_rel,p.price_byn ASC NULLS LAST,p.id ASC'
    USING p_limit,p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION public.search_offers_grouped_inferred_brand_v1(text[],text[],text,text,boolean,boolean,text,integer,integer,text[],text[],boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_offers_grouped_inferred_brand_v1(text[],text[],text,text,boolean,boolean,text,integer,integer,text[],text[],boolean,text) TO anon, authenticated;
-- Refresh the API schema cache after the transaction commits.
NOTIFY pgrst, 'reload schema';
COMMIT;
