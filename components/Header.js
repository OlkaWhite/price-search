"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuthState } from "./AuthProvider";
import TerminalLogo from "./TerminalLogo";
import ThemePreview from "./ThemePreview";

export default function Header() {
  const pathname = usePathname();
  const { isAdmin, authReady, user } = useAuthState();
  if (pathname === "/") return null;

  return (
    <header className="portal-header">
      <TerminalLogo />
      <nav className="portal-top-nav" aria-label="Быстрые ссылки">
            <ThemePreview />
        <Link href="/">Поиск по прайсам</Link>
        {authReady && user && <Link href="/account" aria-current={pathname === "/account" ? "page" : undefined}>Мои заявки</Link>}
        {authReady && isAdmin && <Link href="/admin" aria-current={pathname.startsWith("/admin") ? "page" : undefined}>Админка</Link>}
        <a href="https://t.me/OlkaWhite" target="_blank" rel="noopener noreferrer">Менеджер</a>
      </nav>
    </header>
  );
}
