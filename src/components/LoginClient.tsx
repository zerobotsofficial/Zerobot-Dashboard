"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

interface LoginClientProps {
  allowedDomain: string;
  hasGoogle: boolean;
  hasMicrosoft: boolean;
  initialError?: string;
}

export default function LoginClient({
  allowedDomain,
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
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [pendingUser, setPendingUser] = useState<{
    email: string;
    name?: string;
    password?: string;
  } | null>(
    initialError === "pending_approval" ? { email: "" } : null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(() => {
    if (!initialError) return null;
    if (initialError === "pending_approval") {
      return "Your account is waiting for Admin approval in the Admin Console.";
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

    const normalizedEmail = loginEmail.trim().toLowerCase();
    try {
      const result = await signIn("credentials", {
        email: normalizedEmail,
        password: loginPassword,
        redirect: false,
      });

      if (result?.error) {
        if (result.code === "pending_approval") {
          setPendingUser({ email: normalizedEmail, password: loginPassword });
          setErrorMsg(null);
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

  const handleCheckPendingApproval = async () => {
    if (!pendingUser?.email || !pendingUser?.password) {
      setPendingUser(null);
      setMode("signin");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await signIn("credentials", {
        email: pendingUser.email,
        password: pendingUser.password,
        redirect: false,
      });

      if (result?.error) {
        if (result.code === "pending_approval") {
          setErrorMsg("Still waiting for Admin approval in the Admin Console.");
        } else if (result.code === "suspended_account") {
          setPendingUser(null);
          setErrorMsg("This account is suspended. Please contact your Admin.");
        } else {
          setPendingUser(null);
          setErrorMsg("Unable to sign in. Please try signing in again.");
        }
        return;
      }

      router.push("/authenticator");
      router.refresh();
    } catch {
      setErrorMsg("Could not check approval status. Please try again.");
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
    const normalizedEmail = regEmail.trim().toLowerCase();
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: regName.trim(),
          email: normalizedEmail,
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
        // Admin bootstrap: sign right in and proceed to Google Authenticator setup
        const loginRes = await signIn("credentials", {
          email: normalizedEmail,
          password: regPassword,
          redirect: false,
        });
        if (loginRes && !loginRes.error) {
          router.push("/authenticator");
          router.refresh();
          return;
        }
        setSuccessMsg("Admin account created! Please sign in with your email and password.");
        setLoginEmail(normalizedEmail);
        setRegPassword("");
        setRegConfirmPassword("");
        setMode("signin");
        return;
      }

      // Pending user: show Waiting for Admin Approval screen and block dashboard entry
      setLoginEmail(normalizedEmail);
      setPendingUser({
        email: normalizedEmail,
        name: regName.trim(),
        password: regPassword,
      });
      setRegPassword("");
      setRegConfirmPassword("");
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

        {pendingUser ? (
          <div className="login-stack" role="status" aria-live="polite">
            <div
              className="org-chain-pill"
              style={{ borderRadius: "10px", padding: "12px", justifyContent: "center" }}
            >
              <span className="status-dot" />
              <strong>Waiting for Admin Approval</strong>
            </div>

            {errorMsg && (
              <div className="error-banner" role="alert">
                {errorMsg}
              </div>
            )}

            <p className="card-sub" style={{ textAlign: "center", lineHeight: 1.55 }}>
              {pendingUser.name ? (
                <>
                  Hi <strong>{pendingUser.name}</strong>, your{" "}
                </>
              ) : (
                "Your "
              )}
              account{" "}
              {pendingUser.email ? (
                <>
                  (<strong>{pendingUser.email}</strong>){" "}
                </>
              ) : (
                ""
              )}
              has been submitted to the <strong>Admin Console</strong> for verification. You
              cannot access the dashboard until an Admin approves your account.
            </p>

            {pendingUser.password && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={loading}
                onClick={() => void handleCheckPendingApproval()}
              >
                {loading ? "Checking approval..." : "Check Approval & Enter Dashboard"}
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setPendingUser(null);
                setErrorMsg(null);
                setSuccessMsg(null);
                setMode("signin");
              }}
            >
              Back to Sign In
            </button>
          </div>
        ) : (
          <>
            <div
              className="segmented"
              role="tablist"
              aria-label="Authentication mode"
              style={{ width: "100%" }}
            >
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
              <div
                className="org-chain-pill"
                role="status"
                style={{ borderRadius: "10px", padding: "10px 12px" }}
              >
                <span className="status-dot" />
                <span>{successMsg}</span>
              </div>
            )}

            {mode === "signin" ? (
          <>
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
          </>
        )}
      </div>
    </div>
  );
}
