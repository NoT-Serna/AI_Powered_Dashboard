import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Store Availability Observatory + AI Assistant",
  description:
    "Platform-wide synthetic store availability monitoring dashboard and Groq tool-calling AI assistant.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
