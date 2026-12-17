import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Store Availability Dashboard + AI Chatbot",
  description: "Rappi store availability analytics dashboard and AI assistant",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
