'use client'

import { useAccount, useChainId } from 'wagmi'

/**
 * The network the wallet is really on. useChainId() can't tell: when the wallet sits on a chain
 * missing from the wagmi config it keeps reporting the last supported one, so a wrong-network
 * check built on it passes and the transaction fails instead.
 */
export function useWalletChainId(): number {
    const appChainId = useChainId()
    return useAccount().chainId ?? appChainId
}
