'use client'

import { useMemo, useEffect } from 'react'
import { useChainId } from 'wagmi'
import { parseUnits } from 'viem'
import { useSwapStore } from '@/store/swap-store'
import { useTourStore } from '@/store/tour-store'
import { useMultiDexQuotes } from '@/hooks/useMultiDexQuotes'
import { useDebounce } from '@/hooks/useDebounce'
import { useStablecoinAlternatives } from '@/hooks/useStablecoinAlternatives'
import { bestAltForDex, gainPct, MIN_STABLE_SUGGEST_PCT } from '@/lib/swap-ui'
import { getDexes } from '@coshi190/juno-moneta-sdk'
import { DEX_REGISTRY } from '@/lib/dex-meta'
import { percentDiff } from '@/lib/routing-config'
import { formatDisplayAmount, shortSymbol } from '@/lib/tokens'
import { Card, CardContent } from '@/components/ui/card'
import { TruncatedText } from '@/components/ui/hint'
import { cn } from '@/lib/utils'

const BEST_TAG = (
    <span className="shrink-0 rounded bg-positive/10 px-1.5 py-px text-[11px] font-medium leading-4 text-positive">
        Best
    </span>
)

const STABLE_TAG =
    'shrink-0 rounded bg-amber-500/15 px-1 text-[11px] font-medium text-amber-600 dark:text-amber-400'

/**
 * Live quotes for 1 KUB to USDT on KUB mainnet (2026-12-05), so the "What's new" tour can show
 * "Any stablecoin" at once: only Kublerx has a USDT route, the rest quote KUSDT instead.
 */
const SAMPLE_ROUTES = [
    { dex: 'Junoswap', out: '0.436214', alt: 'KUSDT' },
    { dex: 'UdonSwap', out: '0.437898', alt: 'KUSDT' },
    { dex: 'Ponder Finance', out: '0.437882', alt: 'KUSDT' },
    { dex: 'Diamon Finance', out: '0.425255', alt: 'KUSDT' },
    {
        dex: 'Kublerx',
        best: true,
        selected: true,
        out: '0.437254',
        symbol: 'USDT',
        better: ['0.440116', 'USDC.e', '+0.65%'],
    },
] as const

function SampleRoutes() {
    return (
        <Card data-guide="swap-routes">
            <CardContent className="p-4">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">Route</span>
                    <span className="rounded border border-border px-1.5 text-[10px] font-medium uppercase text-muted-foreground">
                        Sample · 1 KUB → USDT
                    </span>
                </div>
                <div className="mb-2 mt-2 h-px bg-border/60" />
                <div className="space-y-1">
                    {SAMPLE_ROUTES.map((r) => (
                        <div key={r.dex}>
                            <div
                                className={cn(
                                    'flex items-center justify-between gap-2 rounded-lg px-2.5 py-2',
                                    'selected' in r &&
                                        'bg-muted/50 ring-1 ring-inset ring-positive/30'
                                )}
                            >
                                <div className="flex shrink-0 items-center gap-1.5">
                                    <span
                                        className={cn(
                                            'text-xs',
                                            'selected' in r
                                                ? 'font-medium text-foreground'
                                                : 'text-muted-foreground'
                                        )}
                                    >
                                        {r.dex}
                                    </span>
                                    {'best' in r && BEST_TAG}
                                </div>
                                <span className="flex items-center justify-end gap-1 text-xs tabular-nums text-foreground/80">
                                    {r.out}
                                    {'alt' in r ? (
                                        <span className={STABLE_TAG}>{r.alt}</span>
                                    ) : (
                                        <span>{r.symbol}</span>
                                    )}
                                </span>
                            </div>
                            {'better' in r && (
                                <div className="flex justify-end gap-1 px-2.5 text-[11px] tabular-nums text-muted-foreground">
                                    or {r.better[0]}
                                    <span className={STABLE_TAG}>{r.better[1]}</span>
                                    <span className="text-positive">({r.better[2]})</span>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    )
}

export function DexSelectCard() {
    const showSample = useTourStore((s) => !!s.steps[s.index]?.demo?.sampleRoutes)
    const {
        selectedDex,
        setSelectedDex,
        setAutoSelectBestDex,
        tokenIn,
        tokenOut,
        amountIn,
        settings,
        aggRouteKind,
        aggPredictedOut,
        setStableSwitch,
    } = useSwapStore()
    const chainId = useChainId()
    const supportedDexs = getDexes(chainId).map((dex) => dex.dexId)
    // Same debounce as the swap card, so both read the same quote queries instead of
    // this one firing a fresh set per keystroke.
    const debouncedAmountIn = useDebounce(amountIn, 500)
    const amountInBigInt = useMemo(() => {
        if (!debouncedAmountIn || !tokenIn) return 0n
        try {
            return parseUnits(debouncedAmountIn, tokenIn.decimals)
        } catch {
            return 0n
        }
    }, [debouncedAmountIn, tokenIn])
    const { dexQuotes, bestQuoteDex, priceDifferences } = useMultiDexQuotes({
        tokenIn,
        tokenOut,
        amountIn: amountInBigInt,
        enabled: !!tokenIn && !!tokenOut && amountInBigInt > 0n,
    })
    const stableAlts = useStablecoinAlternatives({
        tokenIn,
        tokenOut,
        amountIn: amountInBigInt,
        enabled: !!tokenOut,
    })
    const aggActive = aggRouteKind !== null && aggPredictedOut !== null
    // With "Any stablecoin" on, a DEX with no route to the selected stable shows its best
    // output in another one instead (even a worse one: it's information, and picking it opens
    // a dialog that compares the two before switching).
    const altFor = (dexId: string) =>
        settings.anyStablecoin && tokenOut ? bestAltForDex(stableAlts, dexId) : null
    // A manual pick that can't quote this pair/amount falls back to the best DEX, instead of
    // leaving the card on "No route found" while another DEX has one.
    const selectedHasNoQuote = (() => {
        const q = dexQuotes[selectedDex]
        return !!q && !q.isLoading && !q.quote
    })()
    useEffect(() => {
        if (
            (settings?.autoSelectBestDex || selectedHasNoQuote) &&
            bestQuoteDex &&
            bestQuoteDex !== selectedDex
        ) {
            setSelectedDex(bestQuoteDex)
        }
    }, [bestQuoteDex, selectedDex, setSelectedDex, settings?.autoSelectBestDex, selectedHasNoQuote])
    const availableDexs = Object.values(DEX_REGISTRY).filter((dex) =>
        supportedDexs.includes(dex.id)
    )
    if (showSample) return <SampleRoutes />
    if (!DEX_REGISTRY[selectedDex]) {
        return null
    }
    const renderQuote = (dexId: string) => {
        const quoteData = dexQuotes[dexId]
        if (!quoteData) {
            return <span className="text-xs text-muted-foreground/40">—</span>
        }
        if (quoteData.isLoading) {
            return <span className="animate-pulse text-xs text-muted-foreground/50">···</span>
        }
        if (quoteData.isError || !quoteData.quote || !tokenOut) {
            const alt = altFor(dexId)
            if (!alt) return <span className="text-xs text-muted-foreground/50">No quote</span>
            return (
                <span className="flex items-center justify-end gap-1 text-xs tabular-nums text-foreground/80">
                    <span className="truncate">
                        {formatDisplayAmount(alt.amountOut, alt.token.decimals)}
                    </span>
                    <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        {shortSymbol(alt.token.symbol)}
                    </span>
                </span>
            )
        }
        return (
            <span className="block truncate text-right text-xs tabular-nums text-foreground/80">
                {formatDisplayAmount(quoteData.quote.amountOut, tokenOut.decimals)}{' '}
                <TruncatedText text={tokenOut.symbol} display={shortSymbol(tokenOut.symbol)} />
            </span>
        )
    }
    const renderDiff = (dexId: string) => {
        const quoteData = dexQuotes[dexId]
        if (!quoteData?.quote) return null
        const priceDiff = aggActive
            ? percentDiff(quoteData.quote.amountOut, aggPredictedOut!)
            : priceDifferences[dexId]
        if (priceDiff === null || priceDiff === undefined || priceDiff === 0) return null
        return (
            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/50">
                {priceDiff > 0 ? '+' : ''}
                {priceDiff.toFixed(2)}%
            </span>
        )
    }
    return (
        <Card data-guide="swap-routes">
            <CardContent className="p-4">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">Route</span>
                    <button
                        type="button"
                        onClick={() => {
                            const next = !settings.autoSelectBestDex
                            setAutoSelectBestDex(next)
                            if (next && bestQuoteDex) {
                                setSelectedDex(bestQuoteDex)
                            }
                        }}
                        className={cn(
                            'relative after:absolute after:inset-x-0 h-6 rounded-md px-2 text-xs transition-colors after:-inset-y-2.5',
                            settings.autoSelectBestDex
                                ? 'bg-positive/15 font-medium text-positive'
                                : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                        )}
                    >
                        Auto
                    </button>
                </div>
                <div className="mb-2 mt-2 h-px bg-border/60" />
                <div className="space-y-1">
                    {aggActive && tokenOut && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-positive/[0.05] px-2.5 py-2 ring-1 ring-inset ring-positive/30">
                            <div className="flex shrink-0 items-center gap-1.5">
                                <span className="text-xs font-medium text-foreground">
                                    Junoswap Aggregator
                                </span>
                                {BEST_TAG}
                            </div>
                            <span className="min-w-0 truncate text-xs tabular-nums text-foreground/80">
                                {formatDisplayAmount(aggPredictedOut!, tokenOut.decimals)}{' '}
                                <TruncatedText
                                    text={tokenOut.symbol}
                                    display={shortSymbol(tokenOut.symbol)}
                                />
                            </span>
                        </div>
                    )}
                    {availableDexs.map((dex) => {
                        const isSelected = !aggActive && dex.id === selectedDex
                        const isBest = !aggActive && bestQuoteDex === dex.id
                        const q = dexQuotes[dex.id]
                        const ownAlt = altFor(dex.id)
                        // No quote in the selected coin: the other stable takes its place.
                        const alt = q?.quote ? null : ownAlt
                        // A quote, but another stable pays more on this same DEX: offer it below.
                        const gain =
                            q?.quote && ownAlt && tokenOut
                                ? gainPct(
                                      q.quote.amountOut,
                                      tokenOut.decimals,
                                      ownAlt.amountOut,
                                      ownAlt.token.decimals
                                  )
                                : null
                        const better =
                            ownAlt && gain !== null && gain >= MIN_STABLE_SUGGEST_PCT
                                ? ownAlt
                                : null
                        // Nothing to select: no quote for this pair/amount and no other stable.
                        const noRoute = !!q && !q.isLoading && !q.quote && !alt
                        return (
                            <div key={dex.id}>
                                <button
                                    type="button"
                                    disabled={noRoute}
                                    onClick={() => {
                                        if (alt) {
                                            setStableSwitch({ ...alt, dexId: dex.id })
                                            return
                                        }
                                        setAutoSelectBestDex(false)
                                        setSelectedDex(dex.id)
                                    }}
                                    className={cn(
                                        'w-full rounded-lg px-2.5 py-2 text-left transition-colors',
                                        isSelected
                                            ? 'bg-muted/50 ring-1 ring-inset ring-positive/30'
                                            : noRoute
                                              ? 'cursor-default'
                                              : 'hover:bg-muted/40'
                                    )}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex shrink-0 items-center gap-1.5">
                                            <span
                                                className={cn(
                                                    'truncate text-xs',
                                                    isSelected
                                                        ? 'font-medium text-foreground'
                                                        : 'text-muted-foreground'
                                                )}
                                            >
                                                {dex.displayName}
                                            </span>
                                            {isBest ? BEST_TAG : renderDiff(dex.id)}
                                        </div>
                                        <span className="min-w-0">{renderQuote(dex.id)}</span>
                                    </div>
                                </button>
                                {better && (
                                    <div className="flex justify-end px-2.5">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setStableSwitch({ ...better, dexId: dex.id })
                                            }
                                            className="flex min-w-0 items-center gap-1 rounded px-1 text-[11px] tabular-nums text-muted-foreground hover:text-foreground"
                                        >
                                            or
                                            <span className="truncate">
                                                {formatDisplayAmount(
                                                    better.amountOut,
                                                    better.token.decimals
                                                )}
                                            </span>
                                            <span className="shrink-0 rounded bg-amber-500/15 px-1 font-medium text-amber-600 dark:text-amber-400">
                                                {shortSymbol(better.token.symbol)}
                                            </span>
                                            <span className="text-positive">
                                                (+{gain!.toFixed(2)}%)
                                            </span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            </CardContent>
        </Card>
    )
}
