"use client";

import { useEffect, useState } from "react";

const THEMES = [
  ["dark", "Тёмная"],
  ["pearl", "Жемчуг"],
  ["ice", "Ледяная"],
  ["ivory", "Айвори"],
  ["calm", "Спокойная"],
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
    function syncLocalTheme() {
      const current = document.documentElement.dataset.terminalTheme;
      if (THEMES.some(([key]) => key === current)) setTheme(current);
    }
    window.addEventListener("storage", syncTheme);
    window.addEventListener("b2bpart-theme-change", syncLocalTheme);
    return () => {
      window.removeEventListener("storage", syncTheme);
      window.removeEventListener("b2bpart-theme-change", syncLocalTheme);
    };
  }, []);
  function changeTheme(event) {
    const next = event.target.value;
    document.documentElement.dataset.terminalTheme = next;
    setTheme(next);
    window.dispatchEvent(new Event("b2bpart-theme-change"));
    try { localStorage.setItem("b2bpart-theme", next); } catch {}
  }
  return <label className="theme-picker" title={"Текущая тема: " + THEMES.find(([key]) => key === theme)?.[1]}>
    <span aria-hidden="true">Выбрать тему</span>
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m4 6 4 4 4-4"/></svg>
    <select className="theme-preview-select" aria-label="Выбрать тему" value={theme} onChange={changeTheme}>
      {THEMES.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select>
  </label>;
}
