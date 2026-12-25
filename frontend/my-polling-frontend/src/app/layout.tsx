import './globals.css'
import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Survey Creator',
  description: 'Create a survey and browse published questions.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
            <Link className="text-lg font-bold tracking-tight" href="/">Survey Creator</Link>
            <nav aria-label="Main navigation" className="flex gap-4 text-sm font-medium text-indigo-700">
              <Link className="hover:underline" href="/">Create survey</Link>
              <Link className="hover:underline" href="/questions">Browse surveys</Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-2xl px-4 py-9 sm:px-8 sm:py-14">
          {children}
        </main>
      </body>
    </html>
  )
}

