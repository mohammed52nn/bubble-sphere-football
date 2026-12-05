import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { StadiumBackground } from "@/components/football/StadiumBackground";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuthSession } from "@/hooks/useAuthSession";

const TITLE = "استعادة كلمة السر — فقاعات كرة القدم";
const DESCRIPTION = "اطلب رابط استعادة كلمة السر أو اختر كلمة سر جديدة لحسابك في فقاعات كرة القدم.";

export const Route = createFileRoute("/reset-password")({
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
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const { passwordRecovery } = useAuthSession();
  const [recovery, setRecovery] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    setRecovery(hash.get("type") === "recovery");
  }, []);
  const recovering = recovery === true || passwordRecovery;

  const requestReset = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (resetError) {
      setError("تعذّر إرسال الرابط الآن. تحقق من البريد وحاول مرة أخرى.");
      return;
    }
    setSent(true);
  };

  const updatePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 6) {
      setError("استخدم 6 أحرف على الأقل.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError("تعذّر تغيير كلمة السر. اطلب رابطًا جديدًا وحاول مرة أخرى.");
      return;
    }
    toast.success("تم تغيير كلمة السر وتسجيل الدخول.");
    await navigate({ to: "/favorites", replace: true });
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-x-hidden px-4 py-10">
      <StadiumBackground />
      <section className="glass-card relative w-full max-w-md px-5 py-6 sm:px-7">
        <h1 className="font-display text-center text-2xl font-semibold text-foreground">
          {recovering ? "كلمة سر جديدة" : "استعادة كلمة السر"}
        </h1>
        {recovery === null ? (
          <p className="py-12 text-center text-sm text-muted-foreground">جارٍ التحقق من الرابط…</p>
        ) : recovering ? (
          <form onSubmit={updatePassword} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">كلمة السر الجديدة</Label>
              <Input id="new-password" type="password" autoComplete="new-password" minLength={6} required
                value={password} onChange={(event) => setPassword(event.target.value)} dir="ltr" />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">حفظ كلمة السر</Button>
          </form>
        ) : sent ? (
          <div className="py-8 text-center">
            <p className="text-sm leading-relaxed text-muted-foreground">إذا كان البريد مسجّلًا، ستصلك رسالة فيها رابط الاستعادة.</p>
            <Link to="/auth" search={{ redirect: "/favorites" }} className="mt-5 inline-block text-sm text-primary">العودة لتسجيل الدخول</Link>
          </div>
        ) : (
          <form onSubmit={requestReset} className="mt-6 space-y-4">
            <p className="text-sm leading-relaxed text-muted-foreground">أدخل بريد حسابك وسنرسل لك رابطًا آمنًا لاختيار كلمة سر جديدة.</p>
            <div className="space-y-2">
              <Label htmlFor="reset-email">البريد الإلكتروني</Label>
              <Input id="reset-email" type="email" autoComplete="email" required value={email}
                onChange={(event) => setEmail(event.target.value)} dir="ltr" placeholder="name@example.com" />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
              {busy ? "جارٍ الإرسال…" : "إرسال رابط الاستعادة"}
            </Button>
            <Link to="/auth" search={{ redirect: "/favorites" }} className="block text-center text-xs text-primary">العودة لتسجيل الدخول</Link>
          </form>
        )}
      </section>
    </main>
  );
}
