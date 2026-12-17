export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 text-center">
      <div className="max-w-xl space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-8 shadow-xl">
        <span className="inline-block rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-400">
          Live Deployment Ready
        </span>
        <h1 className="text-3xl font-bold tracking-tight text-white">
          Store Availability Dashboard
        </h1>
        <p className="text-sm text-slate-400">
          Initial Next.js + TypeScript + Tailwind deployment connected to GitHub
          and Vercel. Dashboard metrics, visualizations, and AI chatbot tools
          coming next.
        </p>
      </div>
    </main>
  );
}
