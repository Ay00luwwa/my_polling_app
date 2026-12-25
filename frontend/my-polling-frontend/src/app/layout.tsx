import './globals.css'
import type { Metadata } from 'next'
import Link from 'next/link'
import SiteNav from '../components/SiteNav'

const appName = 'Surveyor'

export const metadata: Metadata = {
  title: {
    default: appName,
    template: `%s | ${appName}`,
  },
  description: 'Create a survey and browse published questions.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <header className="site-header">
          <div className="site-width site-header-inner">
            <Link className="brand" href="/">
              <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
              {appName}
            </Link>
            <SiteNav />
          </div>
        </header>
        <main id="main-content" className="site-width main-layout">
          {children}
        </main>
      </body>
    </html>
  )
}

