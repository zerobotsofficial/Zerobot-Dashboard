"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface AuthenticatorClientProps {
  email: string;
  demoMode: boolean;
  onSignOut: () => Promise<void>;
}

interface SetupData {
  enrolled: boolean;
  email: string;
  qrDataUrl: string | null;
  manualKey: string | null;
}

export default function AuthenticatorClient({
  email,
  demoMode,
  onSignOut,
}: AuthenticatorClientProps) {
  const router = useRouter();
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadSetup = async () => {
    setError(null);
    const res = await fetch("/api/totp/setup", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as SetupData;
      setSetup(data);
    } else {
      setError("Could not initialize Google Authenticator setup.");
    }
  };

  useEffect(() => {
    void loadSetup();
  }, []);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/totp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as { verified?: boolean; error?: string };
      if (!res.ok || !data.verified) {
        setError(data.error ?? "Invalid verification code.");
      } else {
        router.push("/");
        router.refresh();
      }
    } catch {
      setError("Verification request failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSkip = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/totp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skipDemo: true }),
      });
      if (res.ok) {
        router.push("/");
        router.refresh();
      } else {
        setError("Demo skip is disabled.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetSecret = async () => {
    if (setup?.enrolled && code.length !== 6) {
      setError(
        "Enter your current 6-digit authenticator code above to re-link, or ask an Admin to reset 2FA."
      );
      return;
    }
    setLoading(true);
    setError(null);
    const res = await fetch("/api/totp/setup", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Could not re-link authenticator.");
      setLoading(false);
      return;
    }
    setCode("");
    await loadSetup();
    setLoading(false);
  };

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="brand-card">
          <img
            src="/zerobots-brand.png"
            alt="ZEROBOTS — Robotics. Reimagined."
            className="brand-logo-img"
          />
          <div className="brand-portal-tag">Google Authenticator (2FA)</div>
        </div>

        <div>
          <h1 style={{ fontSize: "1.2rem", marginBottom: "4px" }}>
            {setup?.enrolled ? "Two-Factor Verification" : "Link Google Authenticator"}
          </h1>
          <p className="subtitle">
            Account: <strong>{email}</strong>
          </p>
        </div>

        {setup && !setup.enrolled && setup.qrDataUrl && (
          <div className="totp-qr-box">
            <p className="card-sub">
              1. Open <strong>Google Authenticator</strong> on your phone and scan this QR code:
            </p>
            <img
              src={setup.qrDataUrl}
              alt="Google Authenticator QR Code"
              className="totp-qr-img"
            />
            <div className="totp-manual">
              <span className="card-sub">Or enter setup key manually:</span>
              <code>{setup.manualKey}</code>
            </div>
          </div>
        )}

        {setup?.enrolled && (
          <p className="card-sub">
            Open the <strong>Google Authenticator</strong> app on your device and enter the current
            6-digit code for <strong>ZEROBOTS</strong>.
          </p>
        )}

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleVerify} className="login-stack">
          <label className="form-group">
            <span>6-Digit Authenticator Code</span>
            <input
              className="input-field totp-code-input"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              required
              autoFocus
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={loading || code.length !== 6}>
            {loading ? "Verifying..." : "Verify & Enter Dashboard"}
          </button>
        </form>

        <div className="totp-footer-actions">
          {demoMode && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleDemoSkip}
              disabled={loading}
            >
              Skip 2FA (Demo Preview)
            </button>
          )}
          {setup?.enrolled && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleResetSecret}
              disabled={loading}
            >
              Re-link Authenticator
            </button>
          )}
          <form action={onSignOut}>
            <button type="submit" className="btn btn-secondary btn-sm">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
