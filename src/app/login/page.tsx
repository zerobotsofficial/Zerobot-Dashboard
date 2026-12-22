import { redirect } from "next/navigation";
import { auth } from "@/auth";
import LoginClient from "@/components/LoginClient";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const session = await auth();
  if (session) {
    redirect("/");
  }

  const params = await searchParams;

  return (
    <LoginClient
      allowedDomain={process.env.ALLOWED_EMAIL_DOMAIN || "zerobots.com"}
      hasGoogle={Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET)}
      hasMicrosoft={Boolean(
        process.env.AUTH_MICROSOFT_ENTRA_ID_ID && process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET
      )}
      initialError={params.error}
    />
  );
}
