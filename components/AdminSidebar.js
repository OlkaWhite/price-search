"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const groups = [
  { title: "УПРАВЛЕНИЕ", items: [
    ["/admin", "Дашборд"],
    ["/admin/analytics", "Аналитика"],
    ["/admin/orders", "Заказы"],
    ["/admin/users", "Клиенты"],
  ]},
  { title: "ПРАЙСЫ", items: [
    ["/admin/suppliers", "Поставщики"],
    ["/admin/uploads", "Загрузка прайсов"],
    ["/admin/upload-queue", "Массовая загрузка"],
    ["/admin/export", "Выгрузка прайсов"],
    ["/admin/client-prices", "Индивидуальные прайсы"],
    ["/admin/brands", "Бренды"],
  ]},
  { title: "ИНСТРУМЕНТЫ", items: [
    ["/admin/calculator", "Калькулятор"],
    ["/admin/distkontrol", "DistKontrol"],
    ["/admin/settings", "Настройки"],
  ]},
];

export default function AdminSidebar() {
  const pathname = usePathname();
  return (
    <aside className="portal-admin-sidebar">
      <div className="portal-admin-title">Админка <span>PRO</span></div>
      <nav aria-label="Разделы админки">
        {groups.map(group => (
          <div className="portal-admin-group" key={group.title}>
            <div className="portal-admin-group-label">{group.title}</div>
            {group.items.map(([href, label]) => {
              const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
              return <Link key={href} href={href} aria-current={active ? "page" : undefined}>{label}</Link>;
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
