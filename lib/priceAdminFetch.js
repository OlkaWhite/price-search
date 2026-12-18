"use client";
import { supabase } from "./supabaseClient";

export async function priceAdminFetch(url, options = {}) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.access_token) throw new Error("Сессия истекла. Войдите снова.");
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", "Bearer " + data.session.access_token);
  return fetch(url, { ...options, headers, cache: "no-store" });
}
