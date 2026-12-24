'use client'

import { useAccount, useChainId, useSwitchChain } from 'wagmi'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getChainMetadata, supportedChains } from '@/lib/wagmi'
import { toastError } from '@/lib/toast'

/** Shown on every page while the wallet is on a chain the app has no config for. */
export function UnsupportedNetworkBanner() {
    const { isConnected, chainId: walletChainId } = useAccount()
    const appChainId = useChainId()
    const { switchChain, isPending } = useSwitchChain({
        mutation: { onError: (error) => toastError(error, 'Failed to switch network') },
    })

    const isSupported = supportedChains.some((chain) => chain.id === walletChainId)
    if (!isConnected || walletChainId === undefined || isSupported) return null

    const targetName = getChainMetadata(appChainId)?.name ?? `Chain ${appChainId}`
    return (
        <div
            role="alert"
            className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm"
        >
            <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                Your wallet is on a network Junoswap doesn&apos;t support.
            </span>
            <Button
                size="sm"
                isLoading={isPending}
                onClick={() => switchChain({ chainId: appChainId })}
            >
                Switch to {targetName}
            </Button>
        </div>
    )
}
