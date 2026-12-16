import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuthUser } from "@/lib/use-auth-user";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Oficina Vale" },
      { name: "description", content: "Aceda à sua área de cliente da Oficina Vale e veja o histórico do seu carro." },
      { property: "og:title", content: "Entrar — Oficina Vale" },
      { property: "og:description", content: "Área de cliente da Oficina Vale." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Anyone already signed in (including on return from Google) leaves this page for the main screen.
  const { user, ready } = useAuthUser();
  useEffect(() => {
    if (ready && user) navigate({ to: "/", replace: true });
  }, [ready, user, navigate]);

  async function goHome() {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    navigate({ to: "/", replace: true });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setMsg("Email ou palavra-passe incorretos.");
      await goHome();
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin + "/auth", data: { full_name: name, phone } },
      });
      setBusy(false);
      if (error) return setMsg(error.message);
      if (data.session) return goHome();
      setMsg("Conta criada! Verifique o seu email para confirmar e depois entre.");
      setMode("login");
    }
  }

  async function google() {
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (result.error) return setMsg("Não foi possível entrar com Google.");
    if (result.redirected) return;
    await goHome();
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">← Voltar ao site</Link>
        <h1 className="mt-6 text-3xl font-bold text-foreground">{mode === "login" ? "Entrar" : "Criar conta"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Veja o histórico de serviços do seu carro.</p>

        <button
          type="button"
          onClick={google}
          className="mt-6 w-full h-11 rounded-md border border-border bg-white text-[#1f1f1f] text-sm font-medium inline-flex items-center justify-center gap-2"
        >
          <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>
          Continuar com Google
        </button>
        <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" /></div>

        <form onSubmit={submit} className="space-y-3">
          {mode === "signup" && (
            <>
              <input required placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground" />
              <input placeholder="Telefone" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground" />
            </>
          )}
          <input required type="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground" />
          <input required type="password" minLength={6} placeholder="Palavra-passe" aria-label="Palavra-passe" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground" />
          {msg && <p className="text-sm text-brand">{msg}</p>}
          <button disabled={busy} className="w-full h-11 rounded-md bg-brand text-brand-foreground text-sm font-semibold disabled:opacity-60">
            {busy ? "Aguarde…" : mode === "login" ? "Entrar" : "Criar conta"}
          </button>
        </form>
        <button type="button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMsg(null); }} className="mt-4 text-sm text-muted-foreground hover:text-foreground">
          {mode === "login" ? "Não tem conta? Criar conta" : "Já tem conta? Entrar"}
        </button>
      </div>
    </div>
  );
}
