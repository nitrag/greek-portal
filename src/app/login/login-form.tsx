"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { authClient } from "@/lib/auth-client";
import { Turnstile, type TurnstileHandle } from "@/components/turnstile";
import type { TurnstileClientConfig } from "@/server/turnstile";
import { requestSignInAction } from "./actions";

const CODE_LENGTH = 6;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;

/** True when the page runs as an installed app (iOS home screen or any display-mode: standalone). */
function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

const noopSubscribe = () => () => {};

export function LoginForm({ turnstile }: { turnstile?: TurnstileClientConfig | null }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [wrong, setWrong] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);
  const standalone = useSyncExternalStore(noopSubscribe, isStandalone, () => false);
  const verifyingRef = useRef(false);
  const captcha = useRef<TurnstileHandle>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  /** Request the email (link + code). Returns true when it was sent. */
  async function send(): Promise<boolean> {
    setSending(true);
    setError("");
    let turnstileToken: string | undefined;
    if (turnstile) {
      turnstileToken = (await captcha.current?.token()) ?? undefined;
      if (!turnstileToken) {
        setSending(false);
        setError("Could not confirm you are not a bot. Reload the page and try again.");
        return false;
      }
    }
    const res = await requestSignInAction({ email: email.trim().toLowerCase(), name: name.trim() || undefined, turnstileToken }).catch(
      () => ({ ok: false as const, error: "Could not send the email. Try again." }),
    );
    if (turnstile) captcha.current?.reset(); // tokens are single-use: get a fresh one for "Resend email"
    setSending(false);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setCode("");
    setCodeError("");
    setWrong(0);
    setCooldown(RESEND_SECONDS);
    return true;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (await send()) setStep("code");
  }

  async function resend() {
    setResent(false);
    if (await send()) setResent(true);
  }

  const verify = useCallback(
    async (value: string) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      setVerifying(true);
      setCodeError("");
      const { error } = await authClient.signIn.emailOtp({ email: email.trim().toLowerCase(), otp: value, name: name.trim() || undefined });
      if (!error) {
        router.replace("/"); // same landing as the magic link; /pending and approval work as usual
        router.refresh();
        return;
      }
      let msg: string;
      if (error.code === "OTP_EXPIRED") msg = "That code has expired. Request a new one.";
      else if (error.code === "TOO_MANY_ATTEMPTS") msg = "Too many wrong attempts. Request a new code.";
      else if (error.status === 429) msg = "Too many tries. Wait a minute and try again.";
      else {
        const used = wrong + 1;
        setWrong(used);
        const left = MAX_ATTEMPTS - used;
        msg = left > 0 ? `That code is not right. ${left} attempt${left === 1 ? "" : "s"} left.` : "Too many wrong attempts. Request a new code.";
      }
      setCodeError(msg);
      setCode("");
      verifyingRef.current = false;
      setVerifying(false);
    },
    [email, name, wrong, router],
  );

  function onCodeChange(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH); // accepts "123 456" pasted from the email
    setCode(digits);
    if (digits.length === CODE_LENGTH) void verify(digits);
  }

  // The widget stays mounted on both steps so "Resend email" has a token too.
  return (
    <>
      {step === "code" ? renderCode() : renderEmail()}
      {turnstile && <Turnstile ref={captcha} siteKey={turnstile.siteKey} appearance={turnstile.appearance} action="login" />}
    </>
  );

  function renderCode() {
    return (
      <div className="space-y-4 text-center">
        <h2 className="text-lg font-semibold">Check your email</h2>
        <p className="text-sm text-gray-600">
          We sent a sign-in link and a 6-digit code to <strong className="[overflow-wrap:anywhere]">{email}</strong>.
        </p>
        {standalone ? (
          <p className="rounded-lg bg-brand-primary-soft px-3 py-2 text-sm font-medium text-brand-primary-dark">
            Enter the code from your email — links open in Safari, not this app.
          </p>
        ) : (
          <p className="text-sm text-gray-600">Click the link in the email, or enter the code below.</p>
        )}
        <div>
          <label htmlFor="code" className="label">
            6-digit code
          </label>
          <input
            id="code"
            name="code"
            className="input text-center font-mono text-2xl tracking-[0.4em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            placeholder="000000"
            autoFocus={standalone}
            disabled={verifying}
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            aria-describedby={codeError ? "code-error" : undefined}
          />
          {codeError && (
            <p id="code-error" className="mt-2 text-sm text-danger" role="alert">
              {codeError}
            </p>
          )}
          {verifying && <p className="mt-2 text-sm text-gray-500">Signing in…</p>}
        </div>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        {resent && !error && <p className="text-sm text-gray-600">New email sent.</p>}
        <div className="flex flex-col items-center gap-2 text-sm">
          <button className="text-brand-primary underline disabled:text-gray-400 disabled:no-underline" onClick={resend} disabled={cooldown > 0 || sending || verifying}>
            {sending ? "Sending…" : cooldown > 0 ? `Resend email in ${cooldown}s` : "Resend email"}
          </button>
          <button
            className="text-brand-primary underline"
            onClick={() => {
              setStep("email");
              setError("");
              setCodeError("");
              setCode("");
              setResent(false);
            }}
          >
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  function renderEmail() {
    return (
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="label">
            Email address
          </label>
          <input id="email" type="email" required autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="name" className="label">
            Your name <span className="font-normal text-gray-400">(only needed if this is your first time)</span>
          </label>
          <input id="name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary w-full" disabled={sending}>
          {sending ? "Sending…" : "Email me a sign-in link"}
        </button>
      </form>
    );
  }
}
