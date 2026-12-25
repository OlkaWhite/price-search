"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabaseClient";

export default function LoginPage() {
  const router = useRouter();

  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [errorText, setErrorText] = useState("");

  async function redirectByRole(userId) {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      console.error(error);
      router.replace("/account");
      return;
    }

    if (profile?.role === "admin") {
      router.replace("/admin");
    } else {
      router.replace("/account");
    }
  }

  useEffect(() => {
    let mounted = true;

    (async () => {
      const {
        data: { session }
      } = await supabase.auth.getSession();

      if (mounted && session?.user) {
        await redirectByRole(session.user.id);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    setErrorText("");

    if (!email.trim() || !password.trim()) {
      setErrorText("Заполни email и пароль.");
      setLoading(false);
      return;
    }

    try {
      if (mode === "login") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });

        if (error) {
          setErrorText(error.message);
        } else if (data?.user) {
          await redirectByRole(data.user.id);
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password
        });

        if (error) {
          setErrorText(error.message);
        } else {
          const user = data?.user;

          if (user) {
            await supabase.from("profiles").upsert({
              id: user.id,
              email: user.email || email.trim(),
              role: "client"
            });
          }

          setMessage(
            "Аккаунт создан. Если Supabase просит подтверждение email, подтверди почту. Затем войди."
          );
        }
      }
    } catch (e2) {
      console.error(e2);
      setErrorText("Что-то пошло не так.");
    }

    setLoading(false);
  }

  return (
    <div
      className="portal-login portal-secondary"
      style={{
        minHeight: "calc(100dvh - 66px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "var(--terminal-bg)"
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          background: "var(--terminal-surface)",
          border: "1px solid var(--terminal-border)",
          borderRadius: 16,
          padding: 24,
          boxShadow: "0 10px 30px rgba(0,0,0,0.08)"
        }}
      >
        <h1 style={{ margin: 0, fontSize: 28 }}>
          {mode === "login" ? "Вход" : "Регистрация"}
        </h1>

        <p style={{ color: "var(--terminal-muted)", marginTop: 8, marginBottom: 20 }}>
          {mode === "login"
            ? "Войди в личный кабинет клиента."
            : "Создай аккаунт для личного кабинета."}
        </p>

        <div
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 16
          }}
        >
          <button
            onClick={() => setMode("login")}
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid var(--terminal-border)",
              background: mode === "login" ? "var(--terminal-accent)" : "var(--terminal-surface)",
              color: mode === "login" ? "var(--terminal-accent-text)" : "var(--terminal-text)",
              cursor: "pointer"
            }}
          >
            Вход
          </button>

          <button
            onClick={() => setMode("signup")}
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid var(--terminal-border)",
              background: mode === "signup" ? "var(--terminal-accent)" : "var(--terminal-surface)",
              color: mode === "signup" ? "var(--terminal-accent-text)" : "var(--terminal-text)",
              cursor: "pointer"
            }}
          >
            Регистрация
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: 12 }}>
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{
              width: "100%",
              padding: "10px 12px",
              border: "1px solid var(--terminal-border)",
              borderRadius: 10,
              fontSize: 14
            }}
          />

          <input
            type="password"
            placeholder="Пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{
              width: "100%",
              padding: "10px 12px",
              border: "1px solid var(--terminal-border)",
              borderRadius: 10,
              fontSize: 14
            }}
          />

          <button
            type="submit"
            disabled={loading}
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              border: "1px solid var(--terminal-border)",
              background: loading ? "var(--terminal-raised)" : "var(--terminal-accent)",
              color: loading ? "var(--terminal-text)" : "var(--terminal-accent-text)",
              cursor: loading ? "default" : "pointer",
              fontSize: 14
            }}
          >
            {loading
              ? "Подожди..."
              : mode === "login"
              ? "Войти"
              : "Создать аккаунт"}
          </button>
        </form>

        {message && (
          <div
            style={{
              marginTop: 14,
              padding: 12,
              borderRadius: 10,
              border: "1px solid var(--terminal-green-border)",
              background: "var(--terminal-green-light)",
              color: "var(--terminal-green)",
              fontSize: 14
            }}
          >
            {message}
          </div>
        )}

        {errorText && (
          <div
            style={{
              marginTop: 14,
              padding: 12,
              borderRadius: 10,
              border: "1px solid var(--terminal-error-border)",
              background: "var(--terminal-error-light)",
              color: "var(--terminal-error)",
              fontSize: 14
            }}
          >
            {errorText}
          </div>
        )}
      </div>
    </div>
  );
}
