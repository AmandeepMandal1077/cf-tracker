"use client";

import { useState, useEffect, FormEvent } from "react";
import { useSignIn, useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import type { EmailCodeFactor } from "@clerk/types";
import AuthShell from "@/components/auth/auth-shell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";

export default function SignInForm() {
  const TEST_EMAIL = process.env.NEXT_PUBLIC_TEST_EMAIL || "";
  const TEST_PASSWORD = process.env.NEXT_PUBLIC_TEST_PASSWORD || "";
  const TEST_HANDLE = process.env.NEXT_PUBLIC_TEST_HANDLE || "";
  const { isLoaded, signIn, setActive } = useSignIn();
  const { isSignedIn } = useUser();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [showEmailCode, setShowEmailCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifyingSubmit, setVerifyingSubmit] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (isSignedIn) {
      router.push("/");
    }
  }, [isSignedIn, router]);

  const performSignIn = async (identifier: string, pwd: string) => {
    setSubmitting(true);
    setError("");
    if (!isLoaded) return;

    try {
      const signInAttempt = await signIn.create({
        identifier,
        password: pwd,
      });

      if (signInAttempt.status === "complete") {
        await setActive({
          session: signInAttempt.createdSessionId,
          navigate: async () => {
            router.push("/");
          },
        });
      } else if (signInAttempt.status === "needs_second_factor") {
        // Check if email_code is a valid second factor
        // This is required when Client Trust is enabled and the user
        // is signing in from a new device.
        // See https://clerk.com/docs/guides/secure/client-trust
        const emailCodeFactor = signInAttempt.supportedSecondFactors?.find(
          (factor): factor is EmailCodeFactor =>
            factor.strategy === "email_code",
        );

        if (emailCodeFactor) {
          await signIn.prepareSecondFactor({
            strategy: "email_code",
            emailAddressId: emailCodeFactor.emailAddressId,
          });
          setShowEmailCode(true);
        }
      } else {
        console.error(JSON.stringify(signInAttempt, null, 2));
        setError("Unable to sign in. Please try again.");
      }
    } catch (err) {
      console.error(err);
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await performSignIn(email, password);
  };
  const handleEmailCode = async (e: FormEvent) => {
    e.preventDefault();
    setVerifyingSubmit(true);
    setError("");
    if (!isLoaded) return;

    try {
      const signInAttempt = await signIn.attemptSecondFactor({
        strategy: "email_code",
        code,
      });

      if (signInAttempt.status === "complete") {
        await setActive({
          session: signInAttempt.createdSessionId,
          navigate: async () => {
            router.push("/");
          },
        });
      } else {
        console.error(JSON.stringify(signInAttempt, null, 2));
        setError("Verification failed. Please try again.");
      }
    } catch (err) {
      console.error(err);
      setError("Invalid verification code. Please try again.");
    } finally {
      setVerifyingSubmit(false);
    }
  };

  if (isSignedIn) {
    return null;
  }
  if (showEmailCode) {
    return (
      <AuthShell>
        <CardHeader className="px-6">
          <CardTitle className="text-xl">Verify your email</CardTitle>
          <CardDescription className="text-white/60">
            Enter the 6-digit code sent to your inbox.
          </CardDescription>
        </CardHeader>
        {error && (
          <div className="px-6 py-3 mx-6 mb-4 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-md">
            {error}
          </div>
        )}
        <form onSubmit={handleEmailCode} className="mt-2 space-y-4">
          <div className="space-y-2">
            <label htmlFor="code" className="text-sm text-white/70">
              Verification code
            </label>
            <Input
              inputMode="numeric"
              pattern="[0-9]*"
              value={code}
              id="code"
              name="code"
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="bg-black"
            />
          </div>
          <Button
            type="submit"
            className="w-full bg-white/90 text-black hover:bg-white transition-colors duration-150 ease-linear"
            disabled={verifyingSubmit}
          >
            {verifyingSubmit ? "Verifying…" : "Verify"}
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <CardHeader className="px-6">
        <CardTitle className="text-xl">Sign in</CardTitle>
        <CardDescription className="text-white/60">
          Solid, quiet, and fast — no distractions.
        </CardDescription>
      </CardHeader>
      {/* Test credentials prompt (dev only) */}
      {TEST_EMAIL && TEST_HANDLE && (
        <div className="p-6 mt-3 mx-6 mb-2 text-sm text-white/60 bg-white/5 border border-white/10 rounded-md">
          <div className="mb-2">Dev test credentials available:</div>
          <div className="text-xs">
            Handle: <strong>{TEST_HANDLE}</strong>
          </div>
          <div className="text-xs">
            Email: <strong>{TEST_EMAIL}</strong>
          </div>
          <div className="text-xs">
            Password: <strong>{TEST_PASSWORD}</strong>
          </div>
          <div className="mt-3">
            <Button
              onClick={async () => {
                setEmail(TEST_EMAIL);
                setPassword(TEST_PASSWORD);
                await performSignIn(TEST_EMAIL, TEST_PASSWORD);
              }}
              size="sm"
              className="bg-white/10"
              disabled={submitting}
            >
              Use test credentials
            </Button>
          </div>
        </div>
      )}
      {error && (
        <div className="px-6 py-3 mx-6 mb-4 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-md">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="mt-2 space-y-5">
        <div className="space-y-2">
          <label htmlFor="email" className="text-sm text-white/70">
            Email address
          </label>
          <Input
            id="email"
            type="email"
            name="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="bg-black"
            required
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="password" className="text-sm text-white/70">
            Password
          </label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="bg-black pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <Button
          type="submit"
          className="w-full bg-white/90 text-black hover:bg-white transition-colors duration-150 ease-linear"
          disabled={submitting}
        >
          {submitting ? "Signing in…" : "Continue"}
        </Button>

        <div className="text-sm text-white/60">
          {"Don't have an account?"}{" "}
          <Link
            href="/sign-up"
            className="text-white hover:text-white/90 transition-colors duration-150 ease-linear"
          >
            Sign up
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
