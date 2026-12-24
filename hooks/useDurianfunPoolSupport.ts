'use client'

import { useReadContract } from 'wagmi'
import type { Address } from 'viem'
import { durianfunMarketAbi } from '@/services/launchpad/durianfun'

/**
 * Where a graduated Durianfun token really landed. Reads graduatedToKublerx rather than
 * graduationTarget: the target is only the creator's choice, and a failed Kublerx graduation
 * can still end up in Durianfun's own pool. An unreadable flag leaves trading on.
 */
export function useDurianfunPoolSupport(marketAddr: Address | undefined, chainId: number) {
    const { data, isLoading } = useReadContract({
        address: marketAddr,
        abi: durianfunMarketAbi,
        functionName: 'graduatedToKublerx',
        chainId,
        query: { enabled: !!marketAddr },
    })
    return { isUnsupportedPool: data === false, isLoading }
}
