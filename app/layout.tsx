import { Suspense } from 'react'
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { Providers } from './providers'
import { Header } from '@/components/layout/header'
import { UnsupportedNetworkBanner } from '@/components/web3/unsupported-network-banner'
import { GuideTour } from '@/components/layout/guide-tour'
import { WhatsNewPrompt } from '@/components/layout/whats-new'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
    metadataBase: new URL('https://junoswap.trade'),
    title: 'Junoswap — Web3 Aggregation Platform',
    description:
        'Compare DEX rates across multiple chains. Swap tokens at the best price, bridge instantly, and launch your own memecoin — all on Junoswap.',
    openGraph: {
        type: 'website',
        url: 'https://junoswap.trade',
        siteName: 'Junoswap',
        title: 'Junoswap — Web3 Aggregation Platform',
        description:
            'Compare DEX rates across multiple chains. Swap tokens at the best price, bridge instantly, and launch your own memecoin — all on Junoswap.',
    },
    twitter: {
        card: 'summary_large_image',
        title: 'Junoswap — Web3 Aggregation Platform',
        description:
            'Compare DEX rates across multiple chains. Swap tokens at the best price, bridge instantly, and launch your own memecoin — all on Junoswap.',
    },
    keywords: [
        'DeFi',
        'DEX aggregator',
        'token swap',
        'cross-chain bridge',
        'memecoin launchpad',
        'Web3',
        'crypto swap',
        'best swap rates',
    ],
    icons: {
        icon: '/favicon.ico',
    },
}

// Zoom is off by request. iOS Safari ignores userScalable for pinch; see globals.css and providers.tsx.
export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
    userScalable: false,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <body className={inter.className}>
                <Providers>
                    <TooltipProvider delayDuration={200}>
                        <Header />
                        <UnsupportedNetworkBanner />
                        <main className="pb-[calc(min(18vw,71px)+env(safe-area-inset-bottom))] max-xl:[@media(max-height:500px)]:pb-12 xl:pb-0">
                            {children}
                        </main>
                        <Suspense>
                            <GuideTour />
                        </Suspense>
                        <WhatsNewPrompt />
                        <Toaster />
                    </TooltipProvider>
                </Providers>
            </body>
        </html>
    )
}
