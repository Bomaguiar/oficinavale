import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Result = { ok: true } | { ok: false; error: string };

const createInput = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(8).max(72),
  full_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30),
});

/** Admin only: creates a customer account that can sign in straight away. */
export const adminCreateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => createInput.parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (isAdmin !== true) return { ok: false, error: "Sem permissão." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.full_name, ...(data.phone ? { phone: data.phone } : {}) },
    });
    if (error || !created.user) {
      console.error("adminCreateUser failed", error?.message);
      const exists = /already|registered|exists/i.test(error?.message ?? "");
      return { ok: false, error: exists ? "Já existe uma conta com este email." : "Não foi possível criar o utilizador." };
    }
    return { ok: true };
  });

/** Admin only: deletes an account together with its profile and service history. */
export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (isAdmin !== true) return { ok: false, error: "Sem permissão." };
    if (data.userId === context.userId) return { ok: false, error: "Não pode apagar a sua própria conta." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) {
      console.error("adminDeleteUser failed", error.message);
      return { ok: false, error: "Não foi possível apagar o utilizador." };
    }
    return { ok: true };
  });
