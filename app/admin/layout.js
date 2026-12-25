"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthState } from "../../components/AuthProvider";
import AdminSidebar from "../../components/AdminSidebar";

export default function AdminLayout({ children }) {
  const router = useRouter();
  const { authReady, user, isAdmin } = useAuthState();

  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      router.replace("/login");
      return;
    }

    if (!isAdmin) {
      router.replace("/");
    }
  }, [authReady, user, isAdmin, router]);

  if (!authReady) {
    return <div style={{ padding: 24 }}>Проверяю доступ к админке...</div>;
  }

  if (!user || !isAdmin) {
    return <div role="status" style={{ padding: 24 }}>{user ? "Перенаправляю на поиск…" : "Перенаправляю на вход…"}</div>;
  }

  return (
    <div className="portal-admin-shell">
      <AdminSidebar />
      <div className="portal-admin-content">{children}</div>
    </div>
  );
}
