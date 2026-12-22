"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

interface LoginClientProps {
  allowedDomain: string;
  teams: string[];
  hasGoogle: boolean;
  hasMicrosoft: boolean;
  initialError?: string;
}

export default function LoginClient({
  allowedDomain,
  teams,
  hasGoogle,
  hasMicrosoft,
  initialError,
}: LoginClientProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "register">("signin");

  // Sign In state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Registration state
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regTitle, setRegTitle] = useState("Robotics Engineer");
  const [regDept, setRegDept] = useState(teams[0] ?? "Robotics");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() => {
    if (!initialError) return null;
    if (initialError === "pending_approval") {
      return "Your account is awaiting Admin confirmation in the Admin Console.";
    }
    if (initialError === "suspended") {
      return "Your account is suspended. Contact your Admin.";
    }
    return `Access denied. Please sign in with an approved @${allowedDomain} account.`;
  });
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const result = await signIn("credentials", {
        email: loginEmail.trim().toLowerCase(),
        password: loginPassword,
        redirect: false,
      });

      if (result?.error) {
        if (result.code === "pending_approval") {
          setErrorMsg(
            "Your registration is pending Admin confirmation and Team Lead assignment."
          );
        } else if (result.code === "suspended_account") {
          setErrorMsg("This account is suspended. Please contact your Admin.");
        } else {
          setErrorMsg("Invalid email or password.");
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

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (regPassword.length < 8) {
      setErrorMsg("Password must be at least 8 characters long.");
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg("Password and Confirm Password do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: regName.trim(),
          email: regEmail.trim().toLowerCase(),
          title: regTitle.trim(),
          department: regDept,
          password: regPassword,
          confirmPassword: regConfirmPassword,
        }),
      });
      const data = (await res.json()) as {
        registered?: boolean;
        verificationStatus?: string;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.registered) {
        setErrorMsg(data.error ?? "Registration failed.");
        return;
      }

      if (data.verificationStatus === "verified") {
        // First Admin bootstrap: sign right in and proceed to Google Authenticator setup
        const loginRes = await signIn("credentials", {
          email: regEmail.trim().toLowerCase(),
          password: regPassword,
          redirect: false,
        });
        if (!loginRes?.error) {
          router.push("/authenticator");
          router.refresh();
          return;
        }
      }

      setSuccessMsg(
        data.message ??
          "Registration submitted! Wait for Admin confirmation before signing in."
      );
      setLoginEmail(regEmail.trim().toLowerCase());
      setRegPassword("");
      setRegConfirmPassword("");
      setMode("signin");
    } catch {
      setErrorMsg("Network error while registering. Please try again.");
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

        <div className="segmented" role="tablist" aria-label="Authentication mode" style={{ width: "100%" }}>
          <button
            type="button"
            className={mode === "signin" ? "active" : ""}
            style={{ flex: 1, padding: "8px 12px", fontSize: "0.88rem" }}
            onClick={() => {
              setMode("signin");
              setErrorMsg(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={mode === "register" ? "active" : ""}
            style={{ flex: 1, padding: "8px 12px", fontSize: "0.88rem" }}
            onClick={() => {
              setMode("register");
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
          >
            New Registration
          </button>
        </div>

        {errorMsg && (
          <div className="error-banner" role="alert">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="org-chain-pill" role="status" style={{ borderRadius: "10px", padding: "10px 12px" }}>
            <span className="status-dot" />
            <span>{successMsg}</span>
          </div>
        )}

        {mode === "signin" ? (
          <>
            <form onSubmit={handleSignIn} className="login-stack">
              <label className="form-group">
                <span>Work Email</span>
                <input
                  className="input-field"
                  type="email"
                  placeholder={`name@${allowedDomain}`}
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  required
                  autoComplete="email"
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
                {loading ? "Signing in..." : "Sign In"}
              </button>
            </form>

            {(hasGoogle || hasMicrosoft) && (
              <div className="login-form">
                {hasGoogle && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: "100%" }}
                    onClick={() => void signIn("google", { redirectTo: "/authenticator" })}
                  >
                    Continue with Google Workspace
                  </button>
                )}
                {hasMicrosoft && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: "100%" }}
                    onClick={() =>
                      void signIn("microsoft-entra-id", { redirectTo: "/authenticator" })
                    }
                  >
                    Continue with Microsoft 365
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <form onSubmit={handleRegister} className="login-stack">
            <label className="form-group">
              <span>Full Name</span>
              <input
                className="input-field"
                type="text"
                placeholder="e.g. Riya Sharma"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                required
              />
            </label>

            <label className="form-group">
              <span>Work Email</span>
              <input
                className="input-field"
                type="email"
                placeholder={`name@${allowedDomain}`}
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </label>

            <div className="form-grid-two">
              <label className="form-group">
                <span>Position / Title</span>
                <input
                  className="input-field"
                  type="text"
                  value={regTitle}
                  onChange={(e) => setRegTitle(e.target.value)}
                  required
                />
              </label>

              <label className="form-group">
                <span>Team</span>
                <select
                  className="input-field"
                  value={regDept}
                  onChange={(e) => setRegDept(e.target.value)}
                >
                  {teams.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="form-group">
              <span>Password</span>
              <input
                className="input-field"
                type="password"
                minLength={8}
                placeholder="Minimum 8 characters"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                required
                autoComplete="new-password"
              />
            </label>

            <label className="form-group">
              <span>Confirm Password</span>
              <input
                className="input-field"
                type="password"
                minLength={8}
                placeholder="Re-enter your password"
                value={regConfirmPassword}
                onChange={(e) => setRegConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
              />
            </label>

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Creating account..." : "Register Account"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
