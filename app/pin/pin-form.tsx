"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export function PinForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [lockUntil, setLockUntil] = useState(0);
  const [lockRemainingSeconds, setLockRemainingSeconds] = useState(0);
  const pinInputRef = useRef<HTMLInputElement>(null);
  const errorTimeoutRef = useRef<number | null>(null);
  const submittedPinRef = useRef("");
  const nextPath = useMemo(() => searchParams.get("next") || "/", [searchParams]);
  const pinLength = 6;
  const isLocked = lockRemainingSeconds > 0;
  const isLoginPending = isSubmitting || isRedirecting;

  function clearError() {
    if (errorTimeoutRef.current) {
      window.clearTimeout(errorTimeoutRef.current);
      errorTimeoutRef.current = null;
    }

    setError("");
  }

  function showError(message: string) {
    if (errorTimeoutRef.current) {
      window.clearTimeout(errorTimeoutRef.current);
    }

    setError(message);
    errorTimeoutRef.current = window.setTimeout(() => {
      setError("");
      errorTimeoutRef.current = null;
    }, 3400);
  }

  useEffect(() => {
    if (pin.length < pinLength) {
      submittedPinRef.current = "";
    }

    if (pin.length === pinLength && !isLoginPending && !isLocked && submittedPinRef.current !== pin) {
      void loginPin(pin);
    }
  }, [pin, isLoginPending, isLocked]);

  useEffect(() => {
    function updateLockCountdown() {
      setLockRemainingSeconds(Math.max(0, Math.ceil((lockUntil - Date.now()) / 1000)));
    }

    updateLockCountdown();

    if (lockUntil <= Date.now()) return;

    const intervalId = window.setInterval(updateLockCountdown, 250);
    return () => window.clearInterval(intervalId);
  }, [lockUntil]);

  useEffect(() => {
    return () => {
      if (errorTimeoutRef.current) {
        window.clearTimeout(errorTimeoutRef.current);
      }
    };
  }, []);

  function appendPinDigit(digit: string) {
    if (isLocked) return;

    setPin((current) => (current.length >= pinLength ? current : `${current}${digit}`));
    clearError();
  }

  function updatePin(value: string) {
    if (isLocked) return;

    setPin(value.replace(/\D/g, "").slice(0, pinLength));
    clearError();
  }

  function removePinDigit() {
    if (isLocked) return;

    setPin((current) => current.slice(0, -1));
    clearError();
  }

  async function loginPin(pinToSubmit: string) {
    if (pinToSubmit.length !== pinLength || isLocked || isLoginPending || submittedPinRef.current === pinToSubmit) return;

    clearError();
    submittedPinRef.current = pinToSubmit;
    setIsSubmitting(true);
    let shouldKeepPending = false;

    try {
      const response = await fetch("/api/pin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinToSubmit })
      });
      const data = await response.json();

      if (!response.ok) {
        if (data.retryAfter && Number(data.retryAfter) > 0) {
          setLockUntil(Date.now() + Number(data.retryAfter) * 1000);
        }

        throw new Error(data.error || "PIN tidak sesuai.");
      }

      shouldKeepPending = true;
      setIsRedirecting(true);
      router.replace(nextPath.startsWith("/") ? nextPath : "/");
      router.refresh();
    } catch (err) {
      submittedPinRef.current = "";
      showError(err instanceof Error ? err.message : "PIN tidak sesuai.");
      setPin("");
    } finally {
      if (!shouldKeepPending) {
        setIsSubmitting(false);
      }
    }
  }

  function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loginPin(pin);
  }

  return (
    <form className="pin-form" onClick={() => pinInputRef.current?.focus()} onSubmit={submitPin} suppressHydrationWarning>
      {(error || isLocked) && (
        <div className="pin-toast-stack" aria-live="polite">
          {error && (
            <div className="pin-toast pin-toast-error" role="alert">
              {error}
            </div>
          )}
          {isLocked && <div className="pin-toast pin-toast-lock">Terkunci {lockRemainingSeconds} detik</div>}
        </div>
      )}
      <p className="pin-instruction">Masukkan PIN admin untuk melanjutkan.</p>
      <input
        ref={pinInputRef}
        className="pin-hidden-input"
        value={pin}
        onChange={(event) => updatePin(event.target.value)}
        inputMode="numeric"
        type="password"
        aria-label="PIN"
        maxLength={pinLength}
        disabled={isLocked}
        suppressHydrationWarning
        autoFocus
        required
      />
      <div className="pin-dots" aria-hidden="true">
        {Array.from({ length: pinLength }).map((_, index) => (
          <span key={index} className={index < pin.length ? "pin-dot pin-dot-filled" : "pin-dot"} />
        ))}
      </div>
      <div className="pin-keypad" aria-label="Keypad PIN">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <button key={digit} className="pin-key" type="button" onClick={() => appendPinDigit(digit)} disabled={isLocked}>
            {digit}
          </button>
        ))}
        <button className="pin-key pin-key-muted" type="button" onClick={removePinDigit} disabled={isLocked} aria-label="Hapus digit terakhir">
          Hapus
        </button>
        <button className="pin-key" type="button" onClick={() => appendPinDigit("0")} disabled={isLocked}>
          0
        </button>
        <button className="pin-key pin-key-submit" type="submit" disabled={isLoginPending || isLocked || pin.length !== pinLength}>
          Masuk
        </button>
      </div>
    </form>
  );
}
