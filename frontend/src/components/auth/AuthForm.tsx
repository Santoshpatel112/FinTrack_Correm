"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from "@fintrack/shared-contracts";
import { Eye, EyeOff, IndianRupee, Sparkles } from "lucide-react";
import { ApiClientError, fintrackApi } from "@/lib/api-client";
import { Button, Card, CardContent, CardHeader, Input } from "@/components/ui/primitives";

interface AuthFormProps {
  mode: "login" | "register";
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const isRegister = mode === "register";
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput | LoginInput>({
    resolver: zodResolver(isRegister ? registerSchema : loginSchema),
    mode: "onBlur",
    reValidateMode: "onChange",
  });

  async function onSubmit(credentials: RegisterInput | LoginInput) {
    setServerError(null);
    try {
      if (isRegister) {
        await fintrackApi.register(credentials as RegisterInput);
      } else {
        await fintrackApi.login(credentials as LoginInput);
      }
      router.replace("/");
    } catch (error) {
      if (error instanceof ApiClientError) {
        setServerError(error.message);
      } else {
        setServerError("Unable to reach the API Gateway. Please try again.");
      }
    }
  }

  function fillDemoCredentials() {
    setValue("email", "demo@fintrack.in", { shouldValidate: true });
    setValue("password", "DemoUser@123", { shouldValidate: true });
  }

  const registerErrors = errors as Partial<Record<keyof RegisterInput, { message?: string }>>;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f7fa] p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#060d20] text-[#f3b131] shadow-[0_12px_30px_-10px_rgba(6,13,32,0.5)]">
            <IndianRupee className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f1b36]">FinTrack</h1>
          <p className="mt-1 text-sm text-[#5b6478]">
            Personal Finance &amp; Real-Time Expense Alert Tracker
          </p>
        </div>

        <Card className="rounded-3xl shadow-[0_24px_60px_-28px_rgba(15,27,54,0.3)]">
          <CardHeader>
            <h2 className="text-xl font-semibold text-[#0f1b36]">
              {isRegister ? "Create your account" : "Sign in to FinTrack"}
            </h2>
            <p className="text-sm text-[#5b6478]">
              {isRegister
                ? "Start tracking your income, expenses, and alert thresholds."
                : "Enter your credentials or try the seeded demo account."}
            </p>
          </CardHeader>

          <CardContent className="space-y-4">
            {serverError && (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              {isRegister && (
                <div className="space-y-1.5">
                  <label htmlFor="full-name" className="block text-sm font-medium text-slate-800">
                    Full name <span aria-hidden="true">*</span>
                  </label>
                  <Input
                    id="full-name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    placeholder="Aarav Mehta"
                    aria-invalid={Boolean(registerErrors.name)}
                    aria-describedby={registerErrors.name ? "name-error" : undefined}
                    required
                    {...register("name")}
                  />
                  {registerErrors.name && (
                    <p id="name-error" className="text-xs font-medium text-red-600">
                      {registerErrors.name.message}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-sm font-medium text-slate-800">
                  Email address <span aria-hidden="true">*</span>
                </label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  enterKeyHint="next"
                  placeholder="you@example.com"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "email-error" : undefined}
                  required
                  {...register("email")}
                />
                {errors.email && (
                  <p id="email-error" className="text-xs font-medium text-red-600">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="password" className="block text-sm font-medium text-slate-800">
                    Password <span aria-hidden="true">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-700"
                  >
                    {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  enterKeyHint="done"
                  placeholder={isRegister ? "Minimum 8 characters" : "Enter your password"}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? "password-error" : undefined}
                  required
                  {...register("password")}
                />
                {errors.password && (
                  <p id="password-error" className="text-xs font-medium text-red-600">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <Button type="submit" disabled={isSubmitting} className="w-full" size="lg">
                {isSubmitting
                  ? isRegister
                    ? "Creating account..."
                    : "Signing in..."
                  : isRegister
                    ? "Create account"
                    : "Sign in"}
              </Button>
            </form>

            {!isRegister && (
              <div className="rounded-2xl border border-[#f3b131]/40 bg-[#fdf4e1] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#0f1b36]">Seeded Demo Account</p>
                    <p className="text-xs text-[#5b6478]">demo@fintrack.in / DemoUser@123</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={fillDemoCredentials}
                    className="shrink-0 border-[#f3b131]/60 bg-white text-[#1d315f] hover:bg-[#eff1f5]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#f3b131]" />
                    Use Demo
                  </Button>
                </div>
              </div>
            )}

            <p className="pt-1 text-center text-sm text-[#5b6478]">
              {isRegister ? (
                <>
                  Already have an account?{" "}
                  <Link href="/login" className="font-semibold text-[#1d315f] hover:underline">
                    Sign in
                  </Link>
                </>
              ) : (
                <>
                  New to FinTrack?{" "}
                  <Link href="/register" className="font-semibold text-[#1d315f] hover:underline">
                    Create account
                  </Link>
                </>
              )}
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
