"use client";

import { useEffect, useState } from "react";

const THEMES = [
  ["dark", "Тёмная"],
  ["pearl", "Жемчуг"],
  ["ice", "Ледяная"],
  ["ivory", "Айвори"],
];

export default function ThemePreview() {
  const [theme, setTheme] = useState("dark");
  useEffect(() => {
    const current = document.documentElement.dataset.terminalTheme;
    if (THEMES.some(([key]) => key === current)) setTheme(current);
    function syncTheme(event) {
      if (event.key !== "b2bpart-theme") return;
      const next = THEMES.some(([key]) => key === event.newValue) ? event.newValue : "dark";
      document.documentElement.dataset.terminalTheme = next;
      setTheme(next);
    }
    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, []);
  function changeTheme(event) {
    const next = event.target.value;
    document.documentElement.dataset.terminalTheme = next;
    setTheme(next);
    try { localStorage.setItem("b2bpart-theme", next); } catch {}
  }
  return <select className="theme-preview-select" aria-label="Цветовая тема" title="Выбрать цветовую тему" value={theme} onChange={changeTheme}>
    {THEMES.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
  </select>;
}
