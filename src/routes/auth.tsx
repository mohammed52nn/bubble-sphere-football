import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { StadiumBackground } from "@/components/football/StadiumBackground";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { useAuthSession } from "@/hooks/useAuthSession";
import { safeAuthRedirect } from "@/lib/auth-redirect";

const TITLE = "تسجيل الدخول — فقاعات كرة القدم";
const DESCRIPTION = "سجّل الدخول بالبريد وكلمة السر أو بحساب جوجل لحفظ لاعبيك المفضّلين في حسابك.";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: safeAuthRedirect(search["redirect"], "/favorites"),
  }),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function friendlyError(message: string): string {
  if (message.includes("Invalid login credentials")) return "البريد الإلكتروني أو كلمة السر غير صحيحة.";
  if (message.includes("User already registered")) return "هذا البريد مسجّل بالفعل. جرّب تسجيل الدخول.";
  if (message.includes("Email not confirmed")) return "أكّد بريدك الإلكتروني من الرابط المرسل ثم سجّل الدخول.";
  return "تعذّر إتمام العملية الآن. تحقق من البيانات وحاول مرة أخرى.";
}

function AuthPage() {
  const { redirect } = Route.useSearch();
  const destination = safeAuthRedirect(redirect, "/favorites");
  const { user, loading: sessionLoading } = useAuthSession();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  useEffect(() => {
    if (!sessionLoading && user) void navigate({ href: destination, replace: true });
  }, [destination, navigate, sessionLoading, user]);

  const callbackUrl = () => `${window.location.origin}/auth?redirect=${encodeURIComponent(destination)}`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || password.length < 6) {
      setError("أدخل بريدًا صحيحًا وكلمة سر من 6 أحرف على الأقل.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: callbackUrl() },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setConfirmationSent(true);
          return;
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) throw signInError;
      }
      toast.success("تم تسجيل الدخول.");
      await navigate({ href: destination });
    } catch (cause) {
      setError(friendlyError(cause instanceof Error ? cause.message : ""));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: callbackUrl(),
        extraParams: { prompt: "select_account" },
      });
      if (result.error) throw result.error;
      if (result.redirected) return;
      toast.success("تم تسجيل الدخول.");
      await navigate({ href: destination });
    } catch (cause) {
      setError(friendlyError(cause instanceof Error ? cause.message : ""));
      setBusy(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-x-hidden px-4 py-10">
      <StadiumBackground />
      <section className="glass-card relative w-full max-w-md px-5 py-6 sm:px-7">
        <Link to="/" className="mb-5 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowRight className="h-4 w-4" aria-hidden />
          العودة إلى الفقاعات
        </Link>
        {sessionLoading || user ? (
          <p className="py-16 text-center text-sm text-muted-foreground">جارٍ تجهيز حسابك…</p>
        ) : confirmationSent ? (
          <div className="py-8 text-center">
            <MailCheck className="mx-auto h-10 w-10 text-primary" aria-hidden />
            <h1 className="font-display mt-4 text-2xl font-semibold text-foreground">تحقق من بريدك</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              أرسلنا رابط التأكيد إلى {email}. افتحه لتفعيل حسابك، ثم ستعود إلى مفضّلتك.
            </p>
            <Button type="button" variant="outline" className="mt-6" onClick={() => setConfirmationSent(false)}>
              العودة
            </Button>
          </div>
        ) : (
          <>
            <h1 className="font-display text-center text-2xl font-semibold text-foreground">
              {mode === "signin" ? "مرحبًا بعودتك" : "أنشئ حسابك"}
            </h1>
            <p className="mt-2 text-center text-sm text-muted-foreground">احفظ لاعبيك المفضّلين وارجع إليهم من أي جهاز.</p>

            <div className="glass-panel mt-5 grid grid-cols-2 rounded-xl p-1">
              <button type="button" onClick={() => { setMode("signin"); setError(null); }} aria-pressed={mode === "signin"}
                className={`rounded-lg px-3 py-2 text-sm ${mode === "signin" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                تسجيل الدخول
              </button>
              <button type="button" onClick={() => { setMode("signup"); setError(null); }} aria-pressed={mode === "signup"}
                className={`rounded-lg px-3 py-2 text-sm ${mode === "signup" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                حساب جديد
              </button>
            </div>

            <form onSubmit={submit} className="mt-5 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">البريد الإلكتروني</Label>
                <Input id="email" type="email" inputMode="email" autoComplete="email" required value={email}
                  onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" dir="ltr" className="text-start" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">كلمة السر</Label>
                <Input id="password" type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} dir="ltr" className="text-start" />
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
                {busy ? "جارٍ الانتظار…" : mode === "signin" ? "دخول" : "إنشاء الحساب"}
              </Button>
            </form>

            {mode === "signin" && (
              <Link to="/reset-password" className="mt-3 block text-center text-xs text-primary">نسيت كلمة السر؟</Link>
            )}
            <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" /> أو <span className="h-px flex-1 bg-border" />
            </div>
            <GoogleButton onClick={() => void google()} disabled={busy} />
          </>
        )}
      </section>
    </main>
  );
}
