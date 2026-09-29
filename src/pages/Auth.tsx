import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { useAuthActions } from "@convex-dev/auth/react";
import { Logo } from "@/components/Logo";
import { ArrowRight, Loader2, Mail, UserRound } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

interface AuthProps {
  redirectAfterAuth?: string;
}

function resolveRedirectAfterAuth(
  returnTo: string | null,
  fallback = "/dashboard",
) {
  if (returnTo?.startsWith("/") && !returnTo.startsWith("//")) {
    return returnTo;
  }
  return fallback;
}

function Auth({ redirectAfterAuth }: AuthProps = {}) {
  const { isLoading: authLoading, isAuthenticated } = useAuth();
  const { signIn } = useAuthActions();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = resolveRedirectAfterAuth(
    searchParams.get("returnTo"),
    redirectAfterAuth,
  );

  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sudah masuk? Langsung ke dashboard — tanpa kode verifikasi email.
  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      navigate(redirect);
    }
  }, [authLoading, isAuthenticated, navigate, redirect]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      await signIn("password", {
        email: email.trim(),
        password,
        ...(name.trim() ? { name: name.trim() } : {}),
        flow: mode,
      });
      navigate(redirect);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/already exists/i.test(msg)) {
        setError(
          "Email sudah terdaftar. Silakan masuk dengan kata sandi Anda.",
        );
      } else if (/invalid/i.test(msg) || /incorrect/i.test(msg)) {
        setError("Email atau kata sandi salah. Coba lagi.");
      } else {
        setError(
          mode === "signUp"
            ? "Gagal mendaftar. Periksa kembali data Anda."
            : "Gagal masuk. Periksa email & kata sandi Anda.",
        );
      }
      setIsLoading(false);
    }
  };

  const handleGuestLogin = async () => {
    setIsLoading(true);
    setError(null);
    try {
      await signIn("anonymous");
      navigate(redirect);
    } catch (error) {
      console.error("Guest login error:", error);
      setError(
        `Gagal masuk sebagai tamu: ${
          error instanceof Error ? error.message : "kesalahan tidak diketahui"
        }`,
      );
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex flex-col items-center text-center">
            <Link
              to="/"
              className="flex size-14 items-center justify-center rounded-2xl bg-foreground text-background shadow-lg"
            >
              <Logo className="size-9" />
            </Link>
            <h1 className="mt-4 text-2xl font-bold tracking-tight">
              Masuk ke Azane Warehouse
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Dashboard stok &amp; HPP untuk tim internal Azane
            </p>
          </div>

          <Card className="rounded-2xl border-border/70 card-soft">
            <CardHeader className="pb-2 text-center">
              <CardTitle className="text-lg">
                {mode === "signIn" ? "Masuk" : "Daftar Akun"}
              </CardTitle>
              <CardDescription>
                {mode === "signIn"
                  ? "Masuk dengan email & kata sandi Anda"
                  : "Buat akun baru dengan email & kata sandi"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs
                value={mode}
                onValueChange={(v) => {
                  setMode(v as "signIn" | "signUp");
                  setError(null);
                }}
              >
                <TabsList className="mb-4 grid w-full grid-cols-2">
                  <TabsTrigger value="signIn">Masuk</TabsTrigger>
                  <TabsTrigger value="signUp">Daftar</TabsTrigger>
                </TabsList>
              </Tabs>

              <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                {mode === "signUp" && (
                  <div className="grid gap-1.5">
                    <Label htmlFor="auth-name">Nama lengkap</Label>
                    <Input
                      id="auth-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nama Anda"
                      autoComplete="name"
                      disabled={isLoading}
                    />
                  </div>
                )}
                <div className="grid gap-1.5">
                  <Label htmlFor="auth-email">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="auth-email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@contoh.com"
                      type="email"
                      className="h-11 pl-9"
                      autoComplete="email"
                      disabled={isLoading}
                      required
                    />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="auth-password">Kata sandi</Label>
                  <Input
                    id="auth-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === "signUp"
                        ? "Minimal 8 karakter"
                        : "Kata sandi Anda"
                    }
                    type="password"
                    className="h-11"
                    autoComplete={
                      mode === "signUp" ? "new-password" : "current-password"
                    }
                    minLength={8}
                    disabled={isLoading}
                    required
                  />
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <Button
                  type="submit"
                  className="mt-1 h-11 w-full gap-2"
                  disabled={isLoading || !email.trim() || password.length < 8}
                >
                  {isLoading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <>
                      {mode === "signIn" ? "Masuk" : "Daftar & Masuk"}
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </Button>
              </form>

              <div className="my-4 flex items-center gap-3">
                <span className="h-px flex-1 bg-border" />
                <span className="text-xs uppercase text-muted-foreground">
                  atau
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>

              <Button
                type="button"
                variant="outline"
                className="h-11 w-full gap-2"
                onClick={handleGuestLogin}
                disabled={isLoading}
              >
                <UserRound className="size-4" />
                Masuk sebagai Tamu
              </Button>
            </CardContent>
          </Card>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Alat kerja internal tim gudang Azane. Tanpa kode verifikasi email —
            cukup email &amp; kata sandi.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function AuthPage(props: AuthProps) {
  return (
    <Suspense>
      <Auth {...props} />
    </Suspense>
  );
}
