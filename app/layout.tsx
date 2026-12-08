import type { Metadata, Viewport } from 'next'
import { AppHeader } from '../components/AppHeader'
import { ServiceWorker } from '../components/ServiceWorker'
import { TabBar } from '../components/TabBar'
import { currentIdentity } from '../lib/auth/current-player'
import './globals.css'

export const metadata: Metadata = {
  title: 'Brats',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Brats', statusBarStyle: 'black-translucent' },
  icons: { apple: '/icons/icon-180.png' },
}

export const viewport: Viewport = {
  themeColor: '#8ACE00',
  viewportFit: 'cover',
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const signedIn = (await currentIdentity()) !== null
  return (
    <html lang="en">
      <body>
        <AppHeader />
        {children}
        {signedIn && <TabBar />}
        <ServiceWorker />
      </body>
    </html>
  )
}
