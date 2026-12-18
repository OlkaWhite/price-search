import { supabaseAdmin } from "./supabaseAdmin";

export async function requirePriceAdmin(req) {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return { response: Response.json({ error: "Войдите в аккаунт." }, { status: 401 }) };
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) return { response: Response.json({ error: "Сессия истекла. Войдите снова." }, { status: 401 }) };
  const { data: profile, error: roleError } = await supabaseAdmin.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  if (roleError) return { response: Response.json({ error: "Не удалось проверить роль." }, { status: 500 }) };
  if (profile?.role !== "admin") return { response: Response.json({ error: "Только для администратора." }, { status: 403 }) };
  return { user: data.user };
}

export function priceQueueEnabled() {
  return process.env.PRICE_QUEUE_ENABLED === "true";
}

export function legacyPriceWriteBlocked() {
  if (priceQueueEnabled()) {
    return Response.json({ error: "Включена серверная очередь. Используйте раздел «Массовая загрузка». Ручные операции с прайсами временно отключены." }, { status: 409 });
  }
  return null;
}
