"use client";

import { useEffect, useState } from "react";

const THEMES = [
  ["dark", "Тёмная"],
  ["pearl", "1 · Жемчуг"],
  ["ice", "2 · Ледяная"],
  ["ivory", "3 · Айвори"],
];

export default function ThemePreview() {
  const [theme, setTheme] = useState("dark");
  useEffect(() => {
    const current = document.documentElement.dataset.terminalTheme;
    if (THEMES.some(([key]) => key === current)) setTheme(current);
  }, []);
  function changeTheme(event) {
    const next = event.target.value;
    document.documentElement.dataset.terminalTheme = next;
    setTheme(next);
    try { localStorage.setItem("b2bpart-theme-preview", next); } catch {}
  }
  return <select className="theme-preview-select" aria-label="Цветовая тема" title="Сравнить светлые темы" value={theme} onChange={changeTheme}>
    {THEMES.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
  </select>;
}
