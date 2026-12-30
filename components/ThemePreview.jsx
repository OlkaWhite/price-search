"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

const THEMES = [
  ["dark", "Тёмная"],
  ["pearl", "Жемчуг"],
  ["ice", "Ледяная"],
  ["ivory", "Айвори"],
  ["calm", "Спокойная"],
];

export default function ThemePreview() {
  const [theme, setTheme] = useState("dark");
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const menuId = useId();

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

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }
  function placeMenu() {
    const anchor = trigger.current;
    if (!anchor || !anchor.getClientRects().length) {
      setOpen(false);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight;
    const minWidth = anchor.closest('.terminal-sidebar-theme') ? 148 : 190;
    const width = Math.min(Math.max(rect.width, minWidth), viewportWidth - 16);
    const left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, viewportWidth - width - 8));
    const gap = 7;
    const below = viewportHeight - rect.bottom - gap - 8;
    const above = rect.top - gap - 8;
    const naturalHeight = 228;
    const opensAbove = below < naturalHeight && above > below;
    const maxHeight = Math.max(44, opensAbove ? above : below);
    setPosition({
      left, width, maxHeight,
      ...(opensAbove ? { bottom: viewportHeight - rect.top + gap } : { top: rect.bottom + gap }),
    });
  }
  function openMenu() {
    placeMenu();
    setOpen(true);
  }
  useEffect(() => {
    if (!open) return;
    const selected = menu.current?.querySelector('[aria-checked="true"]');
    selected?.focus({ preventScroll: true });
    function outside(event) {
      if (!trigger.current?.contains(event.target) && !menu.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open]);

  function changeTheme(next) {
    document.documentElement.dataset.terminalTheme = next;
    setTheme(next);
    window.dispatchEvent(new Event("b2bpart-theme-change"));
    try { localStorage.setItem("b2bpart-theme", next); } catch {}
    closeMenu(true);
  }
  function handleMenuKey(event) {
    const items = [...(menu.current?.querySelectorAll('[role="menuitemradio"]') || [])];
    if (!items.length) return;
    const index = Math.max(0, items.indexOf(document.activeElement));
    let next;
    if (event.key === "ArrowDown") next = (index + 1) % items.length;
    else if (event.key === "ArrowUp") next = (index + items.length - 1) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "Escape") { event.preventDefault(); closeMenu(true); return; }
    else if (event.key === "Tab") { closeMenu(true); return; }
    else return;
    event.preventDefault();
    items[next]?.focus({ preventScroll: false });
  }
  return <>
    <button ref={trigger} type="button" className="theme-picker" title={"Текущая тема: " + THEMES.find(([key]) => key === theme)?.[1]}
      aria-label="Выбрать тему" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
      onClick={() => open ? closeMenu() : openMenu()}
      onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); if (!open) openMenu(); }
        else if (event.key === "Escape" && open) { event.preventDefault(); closeMenu(true); }
      }}>
      <span>Выбрать тему</span>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m4 6 4 4 4-4"/></svg>
    </button>
    {open && position && createPortal(
      <div ref={menu} className="theme-palette-menu" id={menuId} role="menu" aria-label="Темы оформления"
        style={position} onKeyDown={handleMenuKey}>
        {THEMES.map(([key,label]) =>
          <button type="button" className={"theme-palette-option theme-option-" + key} key={key}
            role="menuitemradio" aria-checked={key === theme} tabIndex={-1} onClick={() => changeTheme(key)}>
            <span className="theme-option-swatch" aria-hidden="true"/>
            <span className="theme-option-label">{label}</span>
            <span className="theme-option-check" aria-hidden="true">{key === theme ? "✓" : ""}</span>
          </button>
        )}
      </div>, document.body)}
  </>;
}
