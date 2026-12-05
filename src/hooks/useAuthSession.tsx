import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

interface AuthSessionValue {
  user: User | null;
  loading: boolean;
  passwordRecovery: boolean;
  signOut: () => Promise<void>;
}

const AuthSessionContext = createContext<AuthSessionValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  useEffect(() => {
    let mounted = true;
    let identityChanged = false;
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    setPasswordRecovery(hash.get("type") === "recovery");
    void supabase.auth.getUser().then(({ data }) => {
      if (!mounted || identityChanged) return;
      setUser(data.user ?? null);
      setLoading(false);
    }).catch(() => {
      if (!mounted || identityChanged) return;
      setUser(null);
      setLoading(false);
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        if (!mounted) return;
        identityChanged = true;
        setPasswordRecovery(true);
        setUser(session?.user ?? null);
        setLoading(false);
        return;
      }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (!mounted) return;
      identityChanged = true;
      setUser(session?.user ?? null);
      setLoading(false);
      if (event === "SIGNED_OUT") {
        setPasswordRecovery(false);
        queryClient.removeQueries({ queryKey: ["favorites"] });
      } else {
        void queryClient.invalidateQueries({ queryKey: ["favorites"] });
      }
      queueMicrotask(() => { if (mounted) void router.invalidate(); });
    });

    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient, router]);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    await navigate({ to: "/", replace: true });
  }, [navigate, queryClient]);

  const value = useMemo(() => ({ user, loading, passwordRecovery, signOut }), [user, loading, passwordRecovery, signOut]);
  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession() {
  const value = useContext(AuthSessionContext);
  if (!value) throw new Error("useAuthSession must be used inside AuthSessionProvider");
  return value;
}
