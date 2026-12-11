import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

type AuthState = {
  user: User | null;
  /** false until the stored session has been read (avoids a wrong icon flash). */
  ready: boolean;
  /** Display name from the auth metadata, or null when none was stored. */
  name: string | null;
};

function readName(user: User | null): string | null {
  const meta = user?.user_metadata as Record<string, unknown> | undefined;
  const raw = meta?.["full_name"] ?? meta?.["name"];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Current signed-in user, kept in sync with sign-in and sign-out. */
export function useAuthUser(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setReady(true);
    });

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setUser(data.session?.user ?? null);
      setReady(true);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  return { user, ready, name: readName(user) };
}
