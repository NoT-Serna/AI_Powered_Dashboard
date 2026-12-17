import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Observatorio de Disponibilidad de Tiendas + Asistente IA",
  description:
    "Panel de monitoreo sintético de disponibilidad de tiendas a nivel de plataforma y asistente IA con herramientas sobre Groq.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
