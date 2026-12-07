import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};
const columns = ["Бренд", "Артикул", "Наименование", "Количество", "Цена BYN"];
const maxBytes = 4000000;

function message(text, status) {
  return new Response(text, { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}

function csvField(value) {
  let s = String(value ?? "");
  // Защита от исполнения формул при открытии CSV в табличном редакторе.
  if (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export async function GET(request, { params }) {
  try {
    const token = params?.token;
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return message("Прайс не найден или ссылка отключена.", 404);
    const format = new URL(request.url).searchParams.get("format") || "xlsx";
    if (format !== "xlsx" && format !== "csv") return message("Поддерживаются format=xlsx и format=csv.", 400);

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      console.error("Client feed: missing server Supabase environment variables");
      return message("Выгрузка временно недоступна. Обратитесь к поставщику.", 503);
    }
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    });
    const { data, error } = await db.rpc("b2b_client_feed_file", { p_token: token });
    if (error) {
      console.error("Client feed RPC error code:", error.code);
      return message("Не удалось сформировать прайс. Обратитесь к поставщику.", 503);
    }
    if (data?.status === "not_found") return message("Прайс не найден или ссылка отключена.", 404);
    if (data?.status === "too_large") return message("Прайс слишком большой. Попросите поставщика разделить бренды на несколько ссылок.", 413);
    if (data?.status !== "ok" || !Array.isArray(data.rows)) return message("Выгрузка временно недоступна.", 503);
    const rows = data.rows.map(r => {
      if (!Array.isArray(r) || r.length !== 5 || !Number.isFinite(Number(r[4]))) throw new Error("Invalid feed row");
      return [String(r[0]), String(r[1]), String(r[2] ?? ""), String(r[3] ?? ""), Number(r[4])];
    });
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Minsk", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    let body, type;
    if (format === "csv") {
      body = Buffer.from("\ufeff" + [columns.map(csvField).join(","), ...rows.map(r => [...r.slice(0, 4).map(csvField), r[4].toFixed(2)].join(","))].join("\r\n") + "\r\n", "utf8");
      type = "text/csv; charset=utf-8";
    } else {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.aoa_to_sheet([columns, ...rows]);
      ws["!cols"] = [{ wch: 20 }, { wch: 28 }, { wch: 90 }, { wch: 17 }, { wch: 18 }];
      ws["!autofilter"] = { ref: ws["!ref"] };
      for (let i = 1; i <= rows.length; i++) {
        const cell = ws[XLSX.utils.encode_cell({ r: i, c: 4 })];
        if (cell) cell.z = "0.00";
      }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Прайс-лист");
      body = XLSX.write(wb, { bookType: "xlsx", type: "buffer", compression: true });
      type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    }
    if (body.byteLength > maxBytes) return message("Прайс слишком большой для скачивания. Выберите меньше брендов.", 413);
    return new Response(body, { headers: { ...headers, "Content-Type": type, "Content-Disposition": `attachment; filename="B2BPart_price_${date}.${format}"` } });
  } catch (e) {
    // Не логируем токены, URL, секретные ключи и содержимое прайсов.
    console.error("Client feed generation failed", e?.name);
    return message("Не удалось сформировать прайс. Обратитесь к поставщику.", 503);
  }
}
