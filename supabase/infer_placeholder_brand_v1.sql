-- Additive, read-only inferred brand for public rows with literal brand placeholder.
-- No data changes; do not use this hint for ordering, supplier disclosure or import.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';

CREATE FUNCTION public.infer_placeholder_brand_v1(p_offer_ids bigint[])
RETURNS TABLE(offer_id bigint, inferred_brand text)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog
AS $function$
BEGIN
  IF p_offer_ids IS NULL OR cardinality(p_offer_ids)>51 THEN
    RAISE EXCEPTION 'Invalid offer ids' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH dictionary(key,canon) AS (
    VALUES ('hp','HP'),
      ('hewlett packard','HP'),
      ('hpe','HPE'),
      ('canon','Canon'),
      ('exegate','ExeGate'),
      ('cactus','Cactus'),
      ('cet','CET'),
      ('kyocera','Kyocera'),
      ('elp','ELP'),
      ('dell','Dell'),
      ('xerox','Xerox'),
      ('ricoh','Ricoh'),
      ('samsung','Samsung'),
      ('asus','Asus'),
      ('kaspersky','Kaspersky'),
      ('лаборатория касперского','Kaspersky'),
      ('lanmaster','LANMASTER'),
      ('konica minolta','Konica Minolta'),
      ('lenovo','Lenovo'),
      ('hi black','Hi-Black'),
      ('nv print','NV-PRINT'),
      ('msi','MSI'),
      ('kingston','Kingston'),
      ('sharp','Sharp'),
      ('g g','G&G'),
      ('hitachi','Hitachi'),
      ('nikon','Nikon'),
      ('deli','Deli'),
      ('epson','Epson'),
      ('huawei','Huawei'),
      ('sakura','Sakura'),
      ('seagate','Seagate'),
      ('gigabyte','Gigabyte'),
      ('pantum','Pantum'),
      ('dahua','Dahua'),
      ('defender','Defender'),
      ('цмо','ЦМО'),
      ('ibm','IBM'),
      ('intel','Intel'),
      ('profiline','Profiline'),
      ('superfine','SuperFine'),
      ('acer','Acer'),
      ('wd','WD'),
      ('western digital','WD'),
      ('netac','Netac'),
      ('cisco','Cisco'),
      ('tp link','TP-Link'),
      ('supermicro','SuperMicro'),
      ('a4tech','A4Tech'),
      ('patriot','Patriot'),
      ('buro','Buro'),
      ('brother','Brother'),
      ('logitech','Logitech'),
      ('galaprint','GalaPrint'),
      ('ubiquiti','Ubiquiti'),
      ('crucial','Crucial'),
      ('toshiba','Toshiba'),
      ('digma','Digma'),
      ('amd','AMD'),
      ('tsc','TSC'),
      ('uniton','Uniton'),
      ('cudy','Cudy'),
      ('oki','OKI'),
      ('hynix','Hynix'),
      ('sk hynix','Hynix'),
      ('d link','D-Link'),
      ('deepcool','Deepcool'),
      ('cabeus','Cabeus'),
      ('adata','ADATA'),
      ('a data','ADATA'),
      ('vention','Vention'),
      ('emc','EMC'),
      ('lomond','Lomond'),
      ('cablexpert','Cablexpert'),
      ('easyprint','EasyPrint'),
      ('makita','Makita'),
      ('netproduct','NetProduct'),
      ('fujitsu','Fujitsu'),
      ('xiaomi','Xiaomi'),
      ('lexmark','Lexmark'),
      ('lg','LG'),
      ('vcom','VCOM'),
      ('mikrotik','MikroTik'),
      ('tenda','Tenda'),
      ('transcend','Transcend'),
      ('ocypus','Ocypus'),
      ('gembird','Gembird'),
      ('sven','Sven'),
      ('sandisk','SanDisk'),
      ('id cooling','ID-Cooling'),
      ('synology','Synology'),
      ('oklick','Oklick'),
      ('itk','ITK'),
      ('powercom','Powercom'),
      ('hikvision','Hikvision'),
      ('microsoft','Microsoft'),
      ('катюша','Катюша'),
      ('nikomax','Nikomax'),
      ('apple','Apple'),
      ('iek','IEK'),
      ('philips','Philips'),
      ('kip','KIP'),
      ('rexant','Rexant'),
      ('schneider electric','Schneider Electric'),
      ('thermalright','Thermalright'),
      ('hyperline','Hyperline'),
      ('yealink','Yealink'),
      ('cyberpower','CyberPower'),
      ('myink','MyInk'),
      ('onkron','ONKRON'),
      ('maibenben','Maibenben'),
      ('zalman','Zalman'),
      ('office kit','Office Kit'),
      ('perfeo','Perfeo'),
      ('kingspec','KingSpec'),
      ('5bites','5bites'),
      ('mercusys','Mercusys'),
      ('aoc','AOC'),
      ('zebra','Zebra'),
      ('bambu lab','BAMBU LAB'),
      ('datalogic','Datalogic'),
      ('alseye','ALSEYE'),
      ('panasonic','Panasonic'),
      ('ugreen','UGREEN'),
      ('fellowes','Fellowes'),
      ('razer','Razer'),
      ('ippon','IPPON'),
      ('ultramounts','ULTRAMOUNTS'),
      ('hgst','HGST'),
      ('aten','ATEN'),
      ('newland','NEWLAND'),
      ('apacer','Apacer'),
      ('apc','APC'),
      ('avision','Avision'),
      ('micron','Micron'),
      ('afox','Afox'),
      ('h3c','H3C'),
      ('kromax','Kromax'),
      ('netis','NETIS'),
      ('snr','SNR'),
      ('brocade','Brocade'),
      ('fanvil','Fanvil'),
      ('m3 mobile','M3 Mobile'),
      ('urovo','UROVO'),
      ('nvidia','NVIDIA'),
      ('asrock','ASRock'),
      ('arctic','Arctic'),
      ('noctua','Noctua'),
      ('corsair','Corsair'),
      ('g skill','G.Skill'),
      ('cooler master','Cooler Master'),
      ('silverstone','SilverStone'),
      ('evga','EVGA'),
      ('pny','PNY'),
      ('quanta','Quanta'),
      ('qnap','QNAP'),
      ('qsan','Qsan'),
      ('twt','TWT'),
      ('satechi','Satechi'),
      ('belkin','Belkin'),
      ('ruckus','Ruckus'),
      ('aruba','Aruba'),
      ('avaya','Avaya'),
      ('fortinet','Fortinet'),
      ('juniper','Juniper'),
      ('eltex','Eltex'),
      ('plantronics','Plantronics'),
      ('poly','Poly'),
      ('jabra','Jabra'),
      ('tcl','TCL'),
      ('benq','BenQ'),
      ('viewsonic','ViewSonic'),
      ('eizo','EIZO'),
      ('fsp','FSP'),
      ('chieftec','Chieftec'),
      ('aerocool','Aerocool'),
      ('thermaltake','Thermaltake'),
      ('palit','Palit'),
      ('sapphire','Sapphire'),
      ('powercolor','PowerColor'),
      ('zotac','Zotac'),
      ('inno3d','Inno3D'),
      ('nzxt','NZXT'),
      ('fractal design','Fractal Design'),
      ('phanteks','Phanteks')
  ), target AS MATERIALIZED (
    SELECT v.id::bigint AS id, lower(btrim(coalesce(v.pn,''))) AS pkey,
      regexp_split_to_array(btrim(regexp_replace(lower(coalesce(v.name::text,'')),'[^[:alnum:]]+',' ','g')),'[[:space:]]+') AS tokens
    FROM public.offers_view v
    WHERE v.id=ANY(p_offer_ids) AND lower(regexp_replace(btrim(coalesce(v.brand::text,'')),'[[:space:]]+',' ','g'))='brand'
      AND length(lower(btrim(coalesce(v.pn,'')))) BETWEEN 4 AND 160
      AND lower(btrim(coalesce(v.pn,''))) ~ '[0-9]'
      AND lower(btrim(coalesce(v.pn,''))) !~ '^[0]+$'
  ), eligible AS (
    SELECT DISTINCT pkey FROM target
  ), reference_brands AS MATERIALIZED (
    SELECT e.pkey,lower(regexp_replace(btrim(v.brand::text),'[[:space:]]+',' ','g')) AS brand_key
    FROM eligible e JOIN public.offers_view v ON lower(btrim(v.pn))=e.pkey
    WHERE v.brand IS NOT NULL AND length(btrim(v.brand::text)) BETWEEN 2 AND 96
      AND v.brand::text !~ '[@[:cntrl:]]' AND v.brand::text !~ '^[0-9]+$'
      AND lower(regexp_replace(btrim(v.brand::text),'[[:space:]]+',' ','g')) NOT IN ('','не определён','не определен','brand','noname','no name','no brand','поставщик','прочее','other','unknown','oem','n/a','na','none','null','не указан','без бренда','производитель')
      AND lower(btrim(v.brand::text))<>e.pkey
  ), reference_one AS (
    SELECT pkey,min(brand_key) AS candidate FROM reference_brands
    GROUP BY pkey HAVING count(DISTINCT brand_key)=1
  ), title_matches AS MATERIALIZED (
    SELECT t.id,lower(regexp_replace(btrim(d.canon),'[[:space:]]+',' ','g')) AS candidate,
      min(d.canon) AS display_name,min(p.position) AS first_position
    FROM target t
    CROSS JOIN LATERAL generate_series(1,least(cardinality(t.tokens),10)) AS p(position)
    CROSS JOIN generate_series(1,3) AS sz(n)
    JOIN dictionary d ON d.key=array_to_string(t.tokens[p.position:p.position+sz.n-1],' ')
    WHERE p.position+sz.n-1<=cardinality(t.tokens)
    GROUP BY t.id,lower(regexp_replace(btrim(d.canon),'[[:space:]]+',' ','g'))
  ), title_one AS (
    SELECT id,min(candidate) AS candidate,min(display_name) AS display_name
    FROM title_matches GROUP BY id HAVING count(*)=1 AND min(first_position)=1
  )
  SELECT t.id,s.display_name FROM target t
    JOIN reference_one r ON r.pkey=t.pkey
    JOIN title_one s ON s.id=t.id AND s.candidate=r.candidate
    ORDER BY t.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.infer_placeholder_brand_v1(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.infer_placeholder_brand_v1(bigint[]) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
