import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(data, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request) {
  try {
    const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!token) return reply({ error: "Войдите в аккаунт." }, 401);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return reply({ error: "Проверьте переменные Supabase в Vercel." }, 500);
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth?.user) return reply({ error: "Сессия истекла. Войдите снова." }, 401);
    const { data: profile, error: profileError } = await db.from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
    if (profileError) { console.error("Export role check", profileError); return reply({ error: "Не удалось проверить роль." }, 500); }
    if (profile?.role !== "admin") return reply({ error: "Доступ только администраторам." }, 403);
    let body;
    try { body = await request.json(); } catch { return reply({ error: "Некорректный запрос." }, 400); }
    if (!body || typeof body !== "object") return reply({ error: "Некорректный запрос." }, 400);
    let result;
    if (body.action === "brands") {
      if (body.after != null && (typeof body.after !== "string" || body.after.length > 1000)) return reply({ error: "Некорректный курсор." }, 400);
      result = await db.rpc("b2b_export_brands", { p_after_key: body.after ?? null });
    } else if (body.action === "rows") {
      if (!Array.isArray(body.brands) || !body.brands.length || body.brands.length > 2000 || body.brands.some(b => typeof b !== "string" || !b.trim() || b.length > 1000)) return reply({ error: "Выберите корректный список брендов (до 2000)." }, 400);
      if (body.after != null && (typeof body.after !== "string" || !/^-?\d{1,19}$/.test(body.after))) return reply({ error: "Некорректный курсор." }, 400);
      result = await db.rpc("b2b_export_rows", { p_brands: [...new Set(body.brands)], p_after_id: body.after ?? null });
    } else return reply({ error: "Неизвестное действие." }, 400);
    if (result.error) {
      console.error("Price export RPC", result.error);
      return reply({ error: "Ошибка получения данных Supabase. Проверьте setup.sql, права и логи Vercel." }, result.error.code === "42501" ? 403 : 500);
    }
    return reply({ rows: result.data || [] });
  } catch (error) {
    console.error("Price export", error);
    return reply({ error: "Не удалось выполнить выгрузку." }, 500);
  }
}

