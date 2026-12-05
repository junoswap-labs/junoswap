'use client'

import { useMemo, useState } from 'react'
import { useAccount, useChainId } from 'wagmi'
import { Droplets, Share2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { TokenIcon, TokenIconPair } from '@/components/ui/token-icon'
import { ConnectModal } from '@/components/web3/connect-modal'
import { Bone, ProgramBackLink, ProgramDetailSkeleton } from '@/components/earn/program-list'
import { AddressRow } from '@/components/earn/staking-pools'
import { AddLiquidityDialog } from '@/components/positions/add-liquidity-dialog'
import { FarmStatusBadge, ProgramMark } from './farm-status-badge'
import { StakeDialog } from './stake-dialog'
import { UnstakeDialog } from './unstake-dialog'
import { useIncentives } from '@/hooks/useIncentives'
import { useIncentiveRewardValues } from '@/hooks/useIncentiveRewardValues'
import { aprNote, useFarmStats } from '@/hooks/useFarmStats'
import { useFarmStakes, toStakedPosition } from '@/hooks/useFarmStakes'
import { useStakerDeposits } from '@/hooks/useStakerDeposits'
import { usePendingRewardsMultiple } from '@/hooks/useRewards'
import { useNowSeconds } from '@/hooks/useNowSeconds'
import { getStakerAddress } from '@/lib/earn-programs'
import { formatDurationShort } from '@/lib/duration'
import { formatAprPercent, formatRewardAmount, formatTvl } from '@/lib/format'
import { formatFeeTier } from '@/lib/liquidity-helpers'
import { formatBalance, formatTokenAmount, getDisplayToken } from '@/lib/tokens'
import { toastSuccess } from '@/lib/toast'
import { formatAddress } from '@/lib/utils'
import { getChainMetadata } from '@/lib/wagmi'
import { farmGroupKey } from '@/services/earn/program-groups'
import { getFarmStatusAt } from '@/services/mining/farm-list'
import { incentiveToPoolData } from '@/services/mining/incentives'
import type { StakedPosition } from '@/types/earn'

function Stat({
    label,
    value,
    sub,
    title,
}: {
    label: string
    value: React.ReactNode
    sub?: string
    title?: string
}) {
    return (
        <div className="min-w-0 px-6 py-4 sm:px-8 lg:first:pl-8">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div
                className="mt-1 truncate text-xl font-bold tracking-tight sm:text-2xl"
                title={title}
            >
                {value}
            </div>
            {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
        </div>
    )
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })

const formatDate = (seconds: number) =>
    new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** The shareable full-screen view of one LP farm: its terms, its numbers, and the viewer's stake. */
export function FarmDetail({ incentiveId }: { incentiveId: string }) {
    const { address: account, isConnected } = useAccount()
    const chainId = useChainId()
    const now = useNowSeconds()
    const { incentives, isLoading, refetch: refetchIncentives } = useIncentives()
    const incentive = incentives.find(
        (i) => i.incentiveId.toLowerCase() === incentiveId.toLowerCase()
    )
    const farmList = useMemo(() => (incentive ? [incentive] : []), [incentive])
    const { valueByIncentiveId } = useIncentiveRewardValues(farmList)
    const { statsByIncentiveId, isLoading: isLoadingStats } = useFarmStats(farmList)

    const { deposits, refetch: refetchDeposits } = useStakerDeposits()
    const { stakes } = useFarmStakes(farmList, deposits)
    // The header treats a half-restored session as disconnected; match it so no stake shows beside "Connect Wallet".
    const owner = isConnected ? account?.toLowerCase() : undefined
    const myStaked = useMemo(
        () => stakes.filter((s) => s.depositor.toLowerCase() === owner).map(toStakedPosition),
        [stakes, owner]
    )
    const { rewards } = usePendingRewardsMultiple(myStaked)

    const [isStakeOpen, setIsStakeOpen] = useState(false)
    const [isAddLiquidityOpen, setIsAddLiquidityOpen] = useState(false)
    const [isConnectOpen, setIsConnectOpen] = useState(false)
    const [unstaking, setUnstaking] = useState<StakedPosition | null>(null)
    const refresh = () => {
        refetchIncentives()
        refetchDeposits()
    }

    if (isLoading && !incentive) return <ProgramDetailSkeleton />
    if (!incentive) {
        return (
            <EmptyState
                title="Farm not found"
                description="This farm does not exist on the connected network."
            />
        )
    }

    const status = getFarmStatusAt(incentive, now)
    const token0 = getDisplayToken(incentive.poolToken0)
    const token1 = getDisplayToken(incentive.poolToken1)
    const rewardToken = getDisplayToken(incentive.rewardTokenInfo)
    const stats = statsByIncentiveId[incentive.incentiveId]
    const isOwner = !!owner && incentive.refundee.toLowerCase() === owner
    const remaining = parseFloat(
        formatTokenAmount(incentive.totalRewardUnclaimed, incentive.rewardTokenInfo.decimals)
    )
    const remainingUsd = valueByIncentiveId[incentive.incentiveId]
    const span = incentive.endTime - incentive.startTime
    const progress =
        status === 'ended'
            ? 100
            : span > 0
              ? Math.min(100, Math.max(0, ((now - incentive.startTime) / span) * 100))
              : 0
    const timing =
        status === 'active'
            ? {
                  label: 'Ends in',
                  value: formatDurationShort(incentive.endTime - now),
                  date: incentive.endTime,
              }
            : status === 'pending'
              ? {
                    label: 'Starts in',
                    value: formatDurationShort(incentive.startTime - now),
                    date: incentive.startTime,
                }
              : {
                    label: 'Ended',
                    value: formatDurationShort(now - incentive.endTime) + ' ago',
                    date: incentive.endTime,
                }
    // An ended farm has nothing to join; only whoever made it or is still staked in it has business here.
    const canJoin = status === 'active'
    const staker = getStakerAddress(chainId, incentive.program)
    const totalPending = myStaked.reduce(
        (sum, sp) => sum + (rewards.get(`${sp.tokenId.toString()}-${sp.incentiveId}`) ?? 0n),
        0n
    )

    return (
        <div className="space-y-6">
            <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-card/60">
                <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
                <div className="relative flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
                    <div className="flex min-w-0 items-center gap-4">
                        <TokenIconPair
                            src0={token0.logo}
                            symbol0={token0.symbol}
                            src1={token1.logo}
                            symbol1={token1.symbol}
                            size="lg"
                            className="shrink-0"
                        />
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="break-words text-xl font-bold tracking-tight sm:text-3xl">
                                    {token0.symbol} / {token1.symbol}
                                </h1>
                                <Badge variant="outline">{formatFeeTier(incentive.poolFee)}</Badge>
                                <FarmStatusBadge status={status} />
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                                <span className="inline-flex items-center gap-1.5">
                                    Earn
                                    <TokenIcon
                                        src={rewardToken.logo}
                                        symbol={rewardToken.symbol}
                                        size="xs"
                                    />
                                    <span className="font-medium text-foreground">
                                        {rewardToken.symbol}
                                    </span>
                                </span>
                                <span className="text-muted-foreground/40">·</span>
                                <ProgramMark program={incentive.program} />
                                <span className="text-muted-foreground/40">·</span>
                                <span>
                                    by{' '}
                                    <a
                                        href={`${getChainMetadata(chainId).explorer}/address/${incentive.refundee}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={incentive.refundee}
                                        className="font-mono hover:text-foreground"
                                    >
                                        {formatAddress(incentive.refundee)}
                                    </a>
                                    {isOwner && ' (you)'}
                                </span>
                            </div>
                        </div>
                    </div>
                    <Button
                        variant="outline"
                        className="shrink-0 self-start sm:self-center"
                        onClick={() => {
                            navigator.clipboard.writeText(window.location.href)
                            toastSuccess('Link copied')
                        }}
                    >
                        <Share2 />
                        Share
                    </Button>
                </div>

                <div className="relative grid grid-cols-2 border-t border-border/50 lg:grid-cols-4 lg:divide-x lg:divide-border/50">
                    <Stat
                        label="APR"
                        value={
                            isLoadingStats ? (
                                <Bone className="h-8 w-20" />
                            ) : (
                                formatAprPercent(stats?.aprPercent)
                            )
                        }
                        sub={isLoadingStats ? undefined : aprNote(stats)}
                    />
                    <Stat
                        label="Staked TVL"
                        value={
                            isLoadingStats ? (
                                <Bone className="h-8 w-20" />
                            ) : stats?.stakedTvlUsd === undefined ? (
                                '—'
                            ) : (
                                formatTvl(stats.stakedTvlUsd)
                            )
                        }
                        sub={`${incentive.numberOfStakes} position${incentive.numberOfStakes === 1 ? '' : 's'}`}
                    />
                    <Stat
                        label="Rewards left"
                        value={`${compact.format(remaining)} ${rewardToken.symbol}`}
                        title={`${remaining.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${rewardToken.symbol}`}
                        sub={
                            remainingUsd === undefined ? undefined : `≈ ${formatTvl(remainingUsd)}`
                        }
                    />
                    <Stat label={timing.label} value={timing.value} sub={formatDate(timing.date)} />
                </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
                <Card className="h-fit">
                    <CardContent className="divide-y divide-border/50 p-0">
                        <div className="space-y-3 p-5">
                            <div className="flex items-baseline justify-between">
                                <h2 className="font-semibold">Schedule</h2>
                                <span className="text-sm text-muted-foreground">
                                    {Math.round(progress)}% elapsed
                                </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-muted/50">
                                <div
                                    className="h-full rounded-full bg-primary transition-all"
                                    style={{ width: `${progress}%` }}
                                />
                            </div>
                            <div className="flex justify-between gap-4 text-xs">
                                <div>
                                    <div className="text-muted-foreground">Start</div>
                                    <div className="mt-0.5">{formatDate(incentive.startTime)}</div>
                                </div>
                                <div className="text-right">
                                    <div className="text-muted-foreground">End</div>
                                    <div className="mt-0.5">{formatDate(incentive.endTime)}</div>
                                </div>
                            </div>
                        </div>
                        <div className="p-5 pt-4">
                            <h2 className="mb-1 font-semibold">Contracts</h2>
                            <div className="divide-y divide-border/50">
                                <AddressRow
                                    label="Pool"
                                    address={incentive.pool}
                                    chainId={chainId}
                                />
                                <AddressRow
                                    label={`${rewardToken.symbol} (reward)`}
                                    address={incentive.rewardToken}
                                    chainId={chainId}
                                />
                                {staker && (
                                    <AddressRow label="Staker" address={staker} chainId={chainId} />
                                )}
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="h-fit lg:sticky lg:top-24">
                    <CardContent className="space-y-4 p-5">
                        <div className="flex items-baseline justify-between">
                            <h2 className="font-semibold">Your stake</h2>
                            {myStaked.length > 0 && (
                                <span className="text-xs text-muted-foreground">
                                    {myStaked.length} position{myStaked.length === 1 ? '' : 's'}
                                </span>
                            )}
                        </div>
                        {isConnected && isLoadingStats && myStaked.length === 0 ? (
                            <Bone className="h-16 w-full rounded-xl" />
                        ) : myStaked.length === 0 ? (
                            <p className="rounded-xl bg-muted/30 p-4 text-sm text-muted-foreground">
                                {!isConnected
                                    ? 'Connect a wallet to see your stake.'
                                    : canJoin
                                      ? `Stake a ${token0.symbol} / ${token1.symbol} position to start earning ${rewardToken.symbol}.`
                                      : 'You have no position staked in this farm.'}
                            </p>
                        ) : (
                            <>
                                <div className="rounded-xl bg-positive/5 p-4">
                                    <div className="text-xs text-muted-foreground">
                                        Pending rewards
                                    </div>
                                    <div className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight">
                                        <TokenIcon
                                            src={rewardToken.logo}
                                            symbol={rewardToken.symbol}
                                            size="xs"
                                        />
                                        <span className="truncate">
                                            {formatRewardAmount(
                                                totalPending,
                                                incentive.rewardTokenInfo.decimals
                                            )}{' '}
                                            {rewardToken.symbol}
                                        </span>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    {myStaked.map((sp) => {
                                        const key = `${sp.tokenId.toString()}-${sp.incentiveId}`
                                        const { position } = sp
                                        return (
                                            <div
                                                key={key}
                                                className="flex items-center justify-between gap-3 rounded-xl border border-border/50 p-3 text-sm"
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-baseline gap-2">
                                                        <span className="font-medium">
                                                            #{sp.tokenId.toString()}
                                                        </span>
                                                        <span className="font-mono text-xs text-positive">
                                                            +
                                                            {formatRewardAmount(
                                                                rewards.get(key) ?? 0n,
                                                                incentive.rewardTokenInfo.decimals
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                                                        {formatBalance(
                                                            position.amount0,
                                                            position.token0Info.decimals
                                                        )}{' '}
                                                        {token0.symbol} +{' '}
                                                        {formatBalance(
                                                            position.amount1,
                                                            position.token1Info.decimals
                                                        )}{' '}
                                                        {token1.symbol}
                                                    </div>
                                                </div>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="shrink-0"
                                                    onClick={() => setUnstaking(sp)}
                                                >
                                                    Unstake &amp; Claim
                                                </Button>
                                            </div>
                                        )
                                    })}
                                </div>
                            </>
                        )}
                        {(canJoin || !isConnected) && status !== 'ended' && (
                            <div className="flex flex-col gap-2">
                                <Button
                                    onClick={() =>
                                        isConnected ? setIsStakeOpen(true) : setIsConnectOpen(true)
                                    }
                                    disabled={isConnected && !canJoin}
                                >
                                    {!isConnected ? 'Connect Wallet' : canJoin ? 'Stake' : 'Soon'}
                                </Button>
                                {isConnected && (
                                    <Button
                                        variant="outline"
                                        onClick={() => setIsAddLiquidityOpen(true)}
                                    >
                                        <Droplets />
                                        Add liquidity
                                    </Button>
                                )}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <StakeDialog
                open={isStakeOpen}
                incentive={incentive}
                onClose={() => setIsStakeOpen(false)}
                onAddLiquidity={() => setIsAddLiquidityOpen(true)}
                onSuccess={refresh}
            />
            <UnstakeDialog
                open={unstaking !== null}
                stakedPosition={unstaking}
                onClose={() => setUnstaking(null)}
                onSuccess={refresh}
            />
            <AddLiquidityDialog
                open={isAddLiquidityOpen}
                initialPool={incentiveToPoolData(incentive)}
                onClose={() => setIsAddLiquidityOpen(false)}
                onSuccess={refresh}
            />
            <ConnectModal open={isConnectOpen} onOpenChange={setIsConnectOpen} />
        </div>
    )
}

/** Returns to the page of the pair this farm rewards. */
export function FarmBackLink({ incentiveId }: { incentiveId: string }) {
    const { incentives } = useIncentives()
    const incentive = incentives.find(
        (i) => i.incentiveId.toLowerCase() === incentiveId.toLowerCase()
    )
    return (
        <ProgramBackLink
            href={`/earn?tab=lp-farming${incentive ? `&asset=${farmGroupKey(incentive)}` : ''}`}
            label={
                incentive
                    ? `${getDisplayToken(incentive.poolToken0).symbol} / ${getDisplayToken(incentive.poolToken1).symbol} farms`
                    : 'All pairs'
            }
        />
    )
}
