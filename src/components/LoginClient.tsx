"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

interface LoginClientProps {
  allowedDomain: string;
  hasGoogle: boolean;
  initialError?: string;
}

export default function LoginClient({
  allowedDomain,
  hasGoogle,
  initialError,
}: LoginClientProps) {
  const router = useRouter();
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() => {
    if (!initialError) return null;
    if (initialError === "not_provisioned") {
      return "No account found. Only an Admin can create Manager and Employee accounts.";
    }
    if (initialError === "pending_approval") {
      return "Your account is awaiting Admin verification.";
    }
    if (initialError === "suspended") {
      return "Your account is suspended. Contact your Admin.";
    }
    return `Access denied. Sign in with an Admin-created @${allowedDomain} account.`;
  });

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    const normalizedEmail = loginEmail.trim().toLowerCase();
    try {
      const result = await signIn("credentials", {
        email: normalizedEmail,
        password: loginPassword,
        redirect: false,
      });

      if (result?.error) {
        if (result.code === "not_provisioned") {
          setErrorMsg(
            "No account found. Only an Admin can create Manager and Employee accounts."
          );
        } else if (result.code === "pending_approval") {
          setErrorMsg("Your account is awaiting Admin verification.");
        } else if (result.code === "suspended_account") {
          setErrorMsg("This account is suspended. Please contact your Admin.");
        } else {
          setErrorMsg("Invalid email, User ID, or password.");
        }
        return;
      }

      router.push("/authenticator");
      router.refresh();
    } catch {
      setErrorMsg("Sign-in failed. Please try again.");
    } finally {
      setLoading(false);
    }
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
          <div className="brand-portal-tag">Internal Employee Portal</div>
        </div>

        {errorMsg && (
          <div className="error-banner" role="alert">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSignIn} className="login-stack">
          <label className="form-group">
            <span>Work Email or User ID</span>
            <input
              className="input-field"
              type="text"
              placeholder={`name@${allowedDomain} or ZB-001`}
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              required
              autoComplete="username"
            />
          </label>

          <label className="form-group">
            <span>Password</span>
            <input
              className="input-field"
              type="password"
              placeholder="Enter your password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? "Signing in..." : "Sign In with Password"}
          </button>
        </form>

        {hasGoogle && (
          <div className="login-form">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: "100%" }}
              onClick={() => void signIn("google", { redirectTo: "/authenticator" })}
            >
              Continue with Google
            </button>
          </div>
        )}

        <p className="card-sub" style={{ textAlign: "center", marginTop: "4px" }}>
          Accounts are provisioned by your Admin. Sign in with Google or your assigned password.
        </p>
      </div>
    </div>
  );
}
