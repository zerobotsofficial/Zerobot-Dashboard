import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const session = await auth();
  if (session) {
    redirect("/");
  }

  const params = await searchParams;
  const hasGoogle = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
  const hasMicrosoft = Boolean(
    process.env.AUTH_MICROSOFT_ENTRA_ID_ID && process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET
  );
  const demoEnabled = process.env.ENABLE_DEMO_LOGIN === "true";
  const allowedDomain = process.env.ALLOWED_EMAIL_DOMAIN || "zerobots.com";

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

        <p className="subtitle">
          Sign in with your <strong>@{allowedDomain}</strong> work account to access the ZEROBOTS dashboard.
        </p>

        {params.error && (
          <div className="error-banner" role="alert">
            Access denied. Please sign in with an approved <strong>@{allowedDomain}</strong> email address.
          </div>
        )}

        <div className="login-stack">
          {hasGoogle && (
            <form
              action={async () => {
                "use server";
                await signIn("google", { redirectTo: "/" });
              }}
            >
              <button type="submit" className="btn btn-primary" style={{ width: "100%" }}>
                Continue with Google Workspace
              </button>
            </form>
          )}

          {hasMicrosoft && (
            <form
              action={async () => {
                "use server";
                await signIn("microsoft-entra-id", { redirectTo: "/" });
              }}
            >
              <button type="submit" className="btn btn-secondary" style={{ width: "100%" }}>
                Continue with Microsoft 365
              </button>
            </form>
          )}
        </div>

        {demoEnabled && (
          <div className="login-form">
            <div className="card-sub">
              <strong>One-Click Demo Role Preview</strong> (disable <code>ENABLE_DEMO_LOGIN</code> before production)
            </div>

            <div className="login-presets">
              <form
                action={async () => {
                  "use server";
                  await signIn("demo", {
                    email: `alex@${allowedDomain}`,
                    role: "admin",
                    redirectTo: "/",
                  });
                }}
              >
                <button type="submit" className="btn btn-primary btn-sm" style={{ width: "100%" }}>
                  CEO (Alex Kim)
                </button>
              </form>

              <form
                action={async () => {
                  "use server";
                  await signIn("demo", {
                    email: `sam@${allowedDomain}`,
                    role: "manager",
                    redirectTo: "/",
                  });
                }}
              >
                <button type="submit" className="btn btn-secondary btn-sm" style={{ width: "100%" }}>
                  Manager (Sam Rivera)
                </button>
              </form>

              <form
                action={async () => {
                  "use server";
                  await signIn("demo", {
                    email: `maya@${allowedDomain}`,
                    role: "employee",
                    redirectTo: "/",
                  });
                }}
              >
                <button type="submit" className="btn btn-secondary btn-sm" style={{ width: "100%" }}>
                  Employee (Maya Patel)
                </button>
              </form>
            </div>

            <form
              className="login-stack"
              action={async (formData) => {
                "use server";
                await signIn("demo", {
                  email: formData.get("email"),
                  role: formData.get("role"),
                  redirectTo: "/",
                });
              }}
            >
              <label className="form-group">
                <span>Or Custom ZEROBOTS Email</span>
                <input
                  className="input-field"
                  type="email"
                  name="email"
                  defaultValue={`alex@${allowedDomain}`}
                  required
                />
              </label>
              <label className="form-group">
                <span>Preview Role</span>
                <select className="input-field" name="role" defaultValue="admin">
                  <option value="employee">Employee</option>
                  <option value="manager">Team Lead (Manager)</option>
                  <option value="admin">CEO / Admin</option>
                </select>
              </label>
              <button type="submit" className="btn btn-primary">
                Sign in to ZEROBOTS
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
