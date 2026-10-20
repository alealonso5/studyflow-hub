import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AlertTriangle, GraduationCap, Loader2, LogIn } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/useAuth";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Iniciar sesion - Academia" },
      {
        name: "description",
        content: "Accede con Supabase Auth para gestionar tus asignaturas reales.",
      },
    ],
  }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const { error: authError, loading, signIn, user } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      void navigate({ to: "/asignaturas", replace: true });
    }
  }, [navigate, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!email.trim()) {
      setFormError("Introduce tu email.");
      return;
    }

    if (!password) {
      setFormError("Introduce tu contrasena.");
      return;
    }

    try {
      await signIn(email.trim(), password);
      await navigate({ to: "/asignaturas", replace: true });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? readableAuthError(error.message)
          : "No se pudo iniciar sesion. Revisa tus datos.",
      );
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <Link
          to="/"
          className="mx-auto mb-6 flex w-fit items-center gap-3 rounded-2xl px-3 py-2 text-foreground transition-colors hover:bg-accent"
        >
          <div className="grid size-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-primary">
            <GraduationCap className="size-6" />
          </div>
          <div className="leading-tight">
            <p className="text-base font-bold">Academia</p>
            <p className="text-xs font-semibold text-muted-foreground">StudyFlow Hub</p>
          </div>
        </Link>

        <Card className="rounded-3xl border-border shadow-card">
          <CardHeader className="space-y-2 text-center">
            <CardTitle className="text-2xl">Iniciar sesion</CardTitle>
            <p className="text-sm text-muted-foreground">
              Entra con un usuario creado en Supabase Auth para probar tus asignaturas reales.
            </p>
          </CardHeader>
          <CardContent>
            {!isSupabaseConfigured ? (
              <Alert className="rounded-2xl border-primary/20 bg-primary/5">
                <AlertTriangle className="size-4" />
                <AlertTitle>Supabase no esta configurado</AlertTitle>
                <AlertDescription>
                  Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local y reinicia Vite.
                </AlertDescription>
              </Alert>
            ) : (
              <form className="space-y-5" onSubmit={handleSubmit}>
                {formError || authError ? (
                  <Alert variant="destructive">
                    <AlertTriangle className="size-4" />
                    <AlertTitle>No se pudo iniciar sesion</AlertTitle>
                    <AlertDescription>{formError ?? readableAuthError(authError)}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="grid gap-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    autoComplete="email"
                    id="email"
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="tu@email.com"
                    type="email"
                    value={email}
                  />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="password">Contrasena</Label>
                  <Input
                    autoComplete="current-password"
                    id="password"
                    onChange={(event) => setPassword(event.target.value)}
                    type="password"
                    value={password}
                  />
                </div>

                <Button className="h-11 w-full rounded-xl" disabled={loading} type="submit">
                  {loading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <LogIn className="size-4" />
                  )}
                  Entrar
                </Button>
              </form>
            )}

            <Button asChild className="mt-4 w-full rounded-xl" variant="ghost">
              <Link to="/">Volver al dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

function readableAuthError(message: string | null) {
  if (!message) {
    return "No se pudo iniciar sesion. Revisa tus datos.";
  }

  const lowerMessage = message.toLowerCase();

  if (lowerMessage.includes("invalid login credentials")) {
    return "Email o contrasena incorrectos.";
  }

  if (lowerMessage.includes("email not confirmed")) {
    return "El email todavia no esta confirmado en Supabase.";
  }

  return message;
}
