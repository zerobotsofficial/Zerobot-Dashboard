import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ZEROBOTS — Internal Employee Dashboard",
  description: "ZEROBOTS Robotics. Reimagined. Internal employee portal with free SSO login.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
