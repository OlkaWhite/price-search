// Caller must have an open transaction and validated rows in price_import_stage.
export async function replacePrice(db,job,{validCount,total,skipped,old,quoteRows=0}) {
    const supplier=await db.query("select id from public.pricelists where id=$1 for update",[job.pricelist_id]);
    if (!supplier.rowCount) throw new Error("Поставщик больше не существует.");
    await db.query("delete from public.offers where pricelist_id=$1",[job.pricelist_id]);
    const inserted=await db.query(`insert into public.offers(pricelist_id,brand,pn,name,qty,price_rub,price_usd,created_at,uploaded_at)
      select $1,coalesce(nullif(brand,''),pn),pn,coalesce(nullif(name,''),pn),nullif(qty,''),
        case when price_rub='По запросу' then price_rub else nullif(price_rub,'')::numeric::text end,
        case when price_usd='По запросу' then price_usd else nullif(price_usd,'')::numeric::text end,now(),now() from price_import_stage`,[job.pricelist_id]);
    if (inserted.rowCount!==validCount) throw new Error("Количество вставленных позиций не совпало с проверенным файлом.");
    await db.query("update public.pricelists set last_upload_at=now(),price_type=$2 where id=$1",[job.pricelist_id,job.price_type]);
    const warnings=[];
    if(skipped) warnings.push(`${skipped} строк пропущено из-за пустого P/N`);
    if(quoteRows) warnings.push(`Позиций с ценой по запросу: ${quoteRows}`);
    const warn=warnings.join(". ") || null;
    await db.query(`insert into public.price_upload_logs(supplier_id,uploaded_by,file_name,price_type,rows_total,rows_inserted,rows_skipped,status,error_text)
      values($1,$2,$3,$4,$5,$6,$7,'ok',$8)`,[job.pricelist_id,job.created_by,job.file_name,job.price_type,total,inserted.rowCount,skipped,warn]);
    await db.query(`update public.price_import_queue set status='ok',phase='Обновлено',progress=100,rows_total=$2,rows_processed=$3,
      rows_inserted=$3,rows_skipped=$4,old_rows=$5,error_text=$6,finished_at=now() where id=$1`,[job.id,total,inserted.rowCount,skipped,old,warn]);
  return inserted.rowCount;
}
