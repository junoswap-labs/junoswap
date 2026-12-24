'use client'

import { useEffect, useMemo } from 'react'
import {
    useAccount,
    useReadContract,
    useReadContracts,
    useSimulateContract,
    useWriteContract,
    usePublicClient,
} from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { maxUint256, zeroAddress, type Address } from 'viem'
import { durianfunMarketAbi, durianfunErc20Abi } from '@/services/launchpad/durianfun'
import {
    afterRouterFee,
    buildRouterTrade,
    durianfunRouterAbi,
    getDurianfunRouter,
} from '@/services/launchpad/durianfun-router'
import { calculateMinOutput } from '@/services/dex/slippage'
import { useSwapStore } from '@/store/swap-store'
import { useReferrer } from '@/hooks/useReferrer'
import { DURIANFUN_TRACKING, trackingSuffix } from '@/lib/tracking'

interface UseDurianfunSwapExecutionParams {
    side: 'buy' | 'sell'
    tokenAddr: Address | null
    marketAddr: Address | null
    amount: bigint
    chainId: number
    /** Junoswap's own address — every Durianfun curve swap accepts a referrer and pays it a fee share. */
    referrer?: Address
    enabled?: boolean
}

interface UseDurianfunSwapExecutionResult {
    execute: () => void
    canExecute: boolean
    expectedOut: bigint
    minOut: bigint
    sellBlockedReason: string | null
    isPreparing: boolean
    isExecuting: boolean
    isConfirming: boolean
    isSuccess: boolean
    isError: boolean
    error: Error | null
    hash: Address | undefined
    /** Junoswap's own fee on top of Durianfun's (1 = 0.001%); 0 when trading direct. */
    routerFeeBps: number
    /** Who the sell approval goes to: Junoswap's router, or the market when trading direct. */
    spender: Address | null
    /** Sell only: token allowance to `spender` must cover `amount` before `execute()` can swap. */
    needsApproval: boolean
    approve: () => void
    isApproving: boolean
    isApproveConfirming: boolean
    isApproveSuccess: boolean
    approveError: Error | null
    approveHash: `0x${string}` | undefined
}

export function useDurianfunSwapExecution({
    side,
    tokenAddr,
    marketAddr,
    amount,
    chainId,
    referrer = zeroAddress,
    enabled = true,
}: UseDurianfunSwapExecutionParams): UseDurianfunSwapExecutionResult {
    const isBuy = side === 'buy'
    const { settings } = useSwapStore()
    const slippageBps = Math.round(settings.slippage * 100)
    const { address } = useAccount()
    const publicClient = usePublicClient({ chainId })
    const userReferrer = useReferrer()

    const router = getDurianfunRouter(chainId)
    const spender = router?.address ?? marketAddr
    const { data: routerConfig } = useReadContracts({
        contracts: [
            { address: router?.address, abi: durianfunRouterAbi, functionName: 'feeBps', chainId },
            {
                address: router?.address,
                abi: durianfunRouterAbi,
                functionName: 'referrer',
                chainId,
            },
        ],
        allowFailure: false,
        query: { enabled: !!router },
    })
    const [routerFeeBps, routerReferrer] = routerConfig ?? [0, zeroAddress]
    // Quoting or trading before the fee is known would promise the user the wrong amount.
    const isRouteReady = !router || !!routerConfig

    const { data: allowance = 0n, refetch: refetchAllowance } = useReadContract({
        address: tokenAddr ?? undefined,
        abi: durianfunErc20Abi,
        functionName: 'allowance',
        args: [address ?? zeroAddress, spender ?? zeroAddress],
        chainId,
        query: { enabled: !isBuy && !!tokenAddr && !!address && !!spender },
    })

    const {
        data: approveHash,
        writeContract: writeApprove,
        isPending: isApproving,
        error: approveWriteError,
    } = useWriteContract()

    const { data: approveReceipt } = useQuery({
        queryKey: ['durianfun-approve-receipt', approveHash],
        queryFn: async () => {
            if (!approveHash || !publicClient) return null
            const r = await publicClient.getTransactionReceipt({ hash: approveHash })
            if (r) refetchAllowance()
            return r
        },
        enabled: !!approveHash && !!publicClient,
        refetchInterval: (query) => (query.state.data ? false : 1000),
    })
    const isApproveConfirming = !!approveHash && !approveReceipt
    const isApproveSuccess = approveReceipt?.status === 'success'
    const approveError =
        (approveWriteError as Error | null) ??
        (approveReceipt?.status === 'reverted' ? new Error('Approval reverted') : null)

    const approve = () => {
        if (!tokenAddr || !spender) return
        writeApprove({
            address: tokenAddr,
            abi: durianfunErc20Abi,
            functionName: 'approve',
            // The router is new and unaudited, so it only ever gets what this sell needs.
            args: [spender, router ? amount : maxUint256],
            chainId,
        })
    }

    const { data: buyQuote } = useReadContract({
        address: marketAddr ?? undefined,
        abi: durianfunMarketAbi,
        functionName: 'quoteBuy',
        args: [afterRouterFee(amount, routerFeeBps)],
        chainId,
        query: { enabled: isBuy && !!marketAddr && amount > 0n && enabled && isRouteReady },
    })

    const { data: sellQuote } = useReadContract({
        address: marketAddr ?? undefined,
        abi: durianfunMarketAbi,
        functionName: 'quoteSell',
        args: [amount],
        chainId,
        query: { enabled: !isBuy && !!marketAddr && amount > 0n && enabled && isRouteReady },
    })

    const expectedOut = isBuy
        ? (buyQuote?.[0] ?? 0n)
        : afterRouterFee(sellQuote?.[0] ?? 0n, routerFeeBps)
    const sellExecutable = sellQuote ? sellQuote[2] : true
    const sellBlockedReason = !isBuy && sellQuote && !sellQuote[2] ? sellQuote[3] : null

    const minOut = useMemo(
        () => calculateMinOutput(expectedOut, slippageBps),
        [expectedOut, slippageBps]
    )

    // Not memoized: a frozen deadline would revert the tx once real time passes it. Recomputed
    // on every render, which is cheap and happens on every amount/quote/allowance update anyway.
    const deadline = BigInt(Math.floor(Date.now() / 1000)) + BigInt(settings.deadlineMinutes) * 60n

    const needsApproval = !isBuy && !!tokenAddr && amount > 0n && allowance < amount

    const canSimulate =
        !!marketAddr &&
        !!address &&
        amount > 0n &&
        // A zero minimum is refused by the router, and unprotected on the market.
        minOut > 0n &&
        (isBuy ? true : !needsApproval && sellExecutable) &&
        enabled &&
        isRouteReady

    const routerTrade =
        router && marketAddr && tokenAddr && address
            ? buildRouterTrade({
                  side,
                  router,
                  market: marketAddr,
                  token: tokenAddr,
                  amount,
                  minOut,
                  user: address,
                  referrer: routerReferrer,
                  deadline,
              })
            : null
    const dataSuffix = DURIANFUN_TRACKING ? trackingSuffix(userReferrer) : undefined

    const routerSimulation = useSimulateContract({
        address: router?.address,
        abi: durianfunRouterAbi,
        functionName: 'execute',
        args: routerTrade ? [routerTrade.params] : undefined,
        value: routerTrade?.value,
        dataSuffix,
        chainId,
        query: { enabled: canSimulate && !!routerTrade },
    })

    const directSimulation = useSimulateContract({
        address: marketAddr ?? undefined,
        abi: durianfunMarketAbi,
        functionName: isBuy ? 'swapExactKubForTokens' : 'swapExactTokensForKub',
        args: isBuy
            ? [minOut, address ?? zeroAddress, referrer, deadline]
            : [amount, minOut, address ?? zeroAddress, referrer, deadline],
        value: isBuy ? amount : undefined,
        dataSuffix,
        chainId,
        query: { enabled: canSimulate && !router },
    })
    const { isLoading: isPreparing } = router ? routerSimulation : directSimulation

    const {
        data: hash,
        writeContract,
        isPending: isExecuting,
        isError: isWriteError,
        error: writeError,
    } = useWriteContract()

    const { data: receipt } = useQuery({
        queryKey: ['durianfun-swap-receipt', hash],
        queryFn: async () => {
            if (!hash || !publicClient) return null
            return publicClient.getTransactionReceipt({ hash })
        },
        enabled: !!hash && !!publicClient,
        refetchInterval: (query) => (query.state.data ? false : 1000),
    })

    const isConfirming = !!hash && !receipt
    const isSuccess = !!receipt && receipt.status === 'success'
    // The router's approval is spent by the sell, so the next one has to ask again.
    useEffect(() => {
        if (isSuccess && !isBuy) refetchAllowance()
    }, [isSuccess, hash, isBuy, refetchAllowance])
    const isError = isWriteError || (!!receipt && receipt.status === 'reverted')
    const error =
        writeError ||
        (isError && receipt?.status === 'reverted' ? new Error('Transaction reverted') : null)

    const canExecute = !!(router ? routerSimulation : directSimulation).data?.request

    const execute = () => {
        if (router) {
            if (routerSimulation.data?.request) writeContract(routerSimulation.data.request)
            return
        }
        if (directSimulation.data?.request) writeContract(directSimulation.data.request)
    }

    return {
        execute,
        canExecute,
        expectedOut,
        minOut,
        sellBlockedReason,
        isPreparing,
        isExecuting,
        isConfirming,
        isSuccess,
        isError,
        error: error as Error | null,
        hash,
        routerFeeBps,
        spender,
        needsApproval,
        approve,
        isApproving,
        isApproveConfirming,
        isApproveSuccess,
        approveError,
        approveHash,
    }
}
