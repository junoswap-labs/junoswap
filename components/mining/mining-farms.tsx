'use client'

import { EARN_PROGRAM_BADGE, getAvailablePrograms, type EarnProgram } from '@/lib/earn-programs'
import { useMemo, useState } from 'react'
import { useAccount, useChainId } from 'wagmi'
import { ArrowUpDown, Droplets, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { TokenIconPair } from '@/components/ui/token-icon'
import { ConnectModal } from '@/components/web3/connect-modal'
import {
    DetailsLink,
    ProgramBackLink,
    ProgramGroupLink,
    ProgramGroupPage,
    ProgramGroupPageSkeleton,
    ProgramGroupSkeleton,
    ProgramRow,
    type ProgramGroupSummary,
    type ProgramMetric,
} from '@/components/earn/program-list'
import { FarmIdentity } from './farm-status-badge'
import {
    FARM_STATUS_ICON,
    FarmMultiSelectMenu,
    FarmSelectMenu,
    FarmStatusToggle,
} from './farm-list-toolbar'
import { useIncentives } from '@/hooks/useIncentives'
import { useIncentiveRewardValues } from '@/hooks/useIncentiveRewardValues'
import { useFarmOwnership } from '@/hooks/useFarmOwnership'
import { APR_HINT, aprNote, useFarmStats, type FarmStats } from '@/hooks/useFarmStats'
import { toStakedPosition, useFarmStakes } from '@/hooks/useFarmStakes'
import { useStakerDeposits } from '@/hooks/useStakerDeposits'
import { useNowSeconds } from '@/hooks/useNowSeconds'
import { formatRelativeTimeShort } from '@/lib/duration'
import { formatAprPercent, formatRewardAmount, formatTvl } from '@/lib/format'
import { getDisplayToken } from '@/lib/tokens'
import {
    farmGroupKey,
    formatAprRange,
    groupPrograms,
    notRunningNote,
    uniqueTokens,
} from '@/services/earn/program-groups'
import {
    DEFAULT_FARM_SORT,
    DEFAULT_FARM_STATUS,
    FARM_OWNERSHIP_OPTIONS,
    FARM_SORT_OPTIONS,
    FARM_STATUS_OPTIONS,
    filterFarms,
    getFarmStatusAt,
    sortFarmsEndedLast,
} from '@/services/mining/farm-list'
import type { FarmOwnershipFilter, FarmSortKey, FarmStatusFilter, Incentive } from '@/types/earn'

interface FarmActions {
    onStake: (incentive: Incentive) => void
    onUnstake: (incentive: Incentive) => void
    onAddLiquidity: (incentive: Incentive) => void
}

function FarmProgramRow({
    incentive,
    stats,
    isLoadingStats,
    rewardValueUsd,
    isStaked,
    now,
    onStake,
    onUnstake,
    onAddLiquidity,
}: FarmActions & {
    incentive: Incentive
    stats: FarmStats | undefined
    isLoadingStats: boolean
    rewardValueUsd: number | undefined
    isStaked: boolean
    now: number
}) {
    const chainId = useChainId()
    const { isConnected } = useAccount()
    const status = getFarmStatusAt(incentive, now)
    const metrics: ProgramMetric[] = [
        {
            label: 'APR',
            value: formatAprPercent(stats?.aprPercent),
            sub: aprNote(stats),
            hint: APR_HINT,
            accent: stats?.aprPercent !== undefined,
            isLoading: isLoadingStats,
        },
        {
            label: 'Staked TVL',
            value: stats?.stakedTvlUsd === undefined ? '—' : formatTvl(stats.stakedTvlUsd),
            sub: `${incentive.numberOfStakes} position${incentive.numberOfStakes === 1 ? '' : 's'}`,
            isLoading: isLoadingStats,
        },
        {
            label: 'Remaining',
            value: `${formatRewardAmount(
                incentive.totalRewardUnclaimed,
                incentive.rewardTokenInfo.decimals
            )} ${getDisplayToken(incentive.rewardTokenInfo).symbol}`,
            sub: rewardValueUsd === undefined ? undefined : formatTvl(rewardValueUsd),
        },
        {
            label: status === 'pending' ? 'Starts' : status === 'active' ? 'Ends' : 'Ended',
            value: formatRelativeTimeShort(
                status === 'pending' ? incentive.startTime : incentive.endTime,
                now
            ),
        },
    ]

    return (
        <ProgramRow
            identity={<FarmIdentity incentive={incentive} size="sm" withProgram />}
            metrics={metrics}
            actions={
                <>
                    {isStaked && (
                        <Button size="sm" variant="outline" onClick={() => onUnstake(incentive)}>
                            Unstake
                        </Button>
                    )}
                    {status !== 'ended' && (
                        <>
                            <Button
                                size="sm"
                                disabled={isConnected && status === 'pending'}
                                onClick={() => onStake(incentive)}
                            >
                                {!isConnected
                                    ? 'Connect Wallet'
                                    : status === 'pending'
                                      ? 'Soon'
                                      : 'Stake'}
                            </Button>
                            {/* A staker already has the liquidity, and the full page offers more. */}
                            {!isStaked && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    title="Add liquidity to this pool"
                                    aria-label="Add liquidity to this pool"
                                    onClick={() => onAddLiquidity(incentive)}
                                >
                                    <Droplets />
                                </Button>
                            )}
                        </>
                    )}
                    <DetailsLink href={`/earn/farm/${incentive.incentiveId}?chain=${chainId}`} />
                </>
            }
        />
    )
}

/** Farms grouped by the pair they reward: pick a pair, then one of its programs. */
export function MiningFarms({
    onStake,
    onUnstake,
    onAddLiquidity,
    onCreate,
    asset,
}: FarmActions & {
    onCreate: () => void
    /** The pair whose page is open; null lists every pair. */
    asset: string | null
}) {
    const chainId = useChainId()
    const { address, isConnected } = useAccount()
    const programOptions: readonly { key: EarnProgram; label: string }[] = getAvailablePrograms(
        chainId
    ).map((program) => ({ key: program, label: EARN_PROGRAM_BADGE[program].label }))
    const now = useNowSeconds()

    const { incentives, isLoading } = useIncentives()
    const { valueByIncentiveId } = useIncentiveRewardValues(incentives)
    const { statsByIncentiveId, isLoading: isLoadingStats } = useFarmStats(incentives)

    const { deposits, isLoading: isLoadingDeposits } = useStakerDeposits()
    const { stakes, isLoading: isLoadingStakes } = useFarmStakes(incentives, deposits)
    const myStaked = useMemo(
        () =>
            stakes
                .filter((s) => s.depositor.toLowerCase() === address?.toLowerCase())
                .map(toStakedPosition),
        [stakes, address]
    )

    const [sort, setSort] = useState<FarmSortKey>(DEFAULT_FARM_SORT)
    const [status, setStatus] = useState<FarmStatusFilter>(DEFAULT_FARM_STATUS)
    const [ownership, setOwnership] = useState<readonly FarmOwnershipFilter[]>([])
    const [programFilter, setProgramFilter] = useState<readonly EarnProgram[]>([])
    const [isConnectModalOpen, setIsConnectModalOpen] = useState(false)

    // Staking moves the NFT into the staker, so the wallet-held sweep alone misses every position
    // already farming. The on-chain deposits and stakes above answer both filters instead.
    const stakedIncentiveIds = useMemo(
        () => new Set(myStaked.map((sp) => sp.incentiveId)),
        [myStaked]
    )
    const { myPoolAddresses: walletPoolAddresses, isLoading: isLoadingWallet } = useFarmOwnership(
        incentives,
        ownership.includes('match-my-position') ? 'match-my-position' : 'all'
    )
    const myPoolAddresses = useMemo(() => {
        const owner = address?.toLowerCase()
        const pools = new Set(walletPoolAddresses)
        for (const d of deposits) {
            if (d.depositor.toLowerCase() === owner) pools.add(d.position.poolAddress.toLowerCase())
        }
        return pools
    }, [walletPoolAddresses, deposits, address])
    const isLoadingOwnership =
        isLoadingWallet ||
        (ownership.includes('my-staked') && (isLoadingDeposits || isLoadingStakes))

    const { groups, counts } = useMemo(() => {
        const ctx = {
            now,
            rewardValueUsd: valueByIncentiveId,
            stakedIncentiveIds,
            myPoolAddresses,
        }
        const byProgram =
            programFilter.length === 0
                ? incentives
                : incentives.filter((i) => programFilter.includes(i.program))
        const matching = filterFarms(byProgram, { status: [], ownership }, ctx)
        const withStatus = (key: FarmStatusFilter) =>
            filterFarms(matching, { status: [key], ownership: [] }, ctx)
        // On a pair's page the toggle counts that pair alone.
        const countOf = (key: FarmStatusFilter) =>
            withStatus(key).filter((i) => !asset || farmGroupKey(i) === asset).length
        return {
            groups: groupPrograms(sortFarmsEndedLast(withStatus(status), sort, ctx), farmGroupKey),
            counts: {
                all: countOf('all'),
                active: countOf('active'),
                upcoming: countOf('upcoming'),
                ended: countOf('ended'),
            },
        }
    }, [
        asset,
        incentives,
        programFilter,
        status,
        ownership,
        sort,
        now,
        valueByIncentiveId,
        stakedIncentiveIds,
        myPoolAddresses,
    ])

    /** Every action here needs a wallet; without one it opens the connect dialog instead. */
    const withWallet =
        <A extends unknown[]>(action: (...args: A) => void) =>
        (...args: A) =>
            isConnected ? action(...args) : setIsConnectModalOpen(true)

    const createButton = (
        <Button variant="outline" aria-label="Create Program" onClick={withWallet(onCreate)}>
            <Plus />
            <span>
                Create<span className="hidden sm:inline"> Program</span>
            </span>
        </Button>
    )

    const filters = (
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <FarmStatusToggle
                value={status}
                options={FARM_STATUS_OPTIONS}
                icons={FARM_STATUS_ICON}
                counts={isLoading ? undefined : counts}
                onChange={setStatus}
                ariaLabel="Filter by status"
            />
            <div className="flex flex-wrap items-center gap-2">
                {programOptions.length > 1 && (
                    <FarmMultiSelectMenu
                        value={programFilter}
                        options={programOptions}
                        onChange={setProgramFilter}
                        allLabel="All Rewards"
                        ariaLabel="Filter by reward model"
                    />
                )}
                {isConnected && (
                    <FarmMultiSelectMenu
                        value={ownership}
                        options={FARM_OWNERSHIP_OPTIONS}
                        onChange={setOwnership}
                        allLabel="All Farms"
                        ariaLabel="Filter farms"
                    />
                )}
                <FarmSelectMenu
                    value={sort}
                    options={FARM_SORT_OPTIONS}
                    onChange={setSort}
                    icon={<ArrowUpDown className="h-3.5 w-3.5 opacity-70" />}
                    ariaLabel="Sort by"
                />
            </div>
        </div>
    )
    const summarize = (lead: Incentive, items: readonly Incentive[]): ProgramGroupSummary => {
        const token0 = getDisplayToken(lead.poolToken0)
        const token1 = getDisplayToken(lead.poolToken1)
        const ids = new Set(items.map((i) => i.incentiveId))
        const staked = myStaked.filter((sp) => ids.has(sp.incentiveId)).length
        const open = items.filter((i) => getFarmStatusAt(i, now) !== 'ended')
        const scheduled = open.filter((i) => getFarmStatusAt(i, now) === 'pending').length
        const ended = items.length - open.length
        return {
            icon: (
                <TokenIconPair
                    src0={token0.logo}
                    symbol0={token0.symbol}
                    src1={token1.logo}
                    symbol1={token1.symbol}
                    size="md"
                    className="shrink-0"
                />
            ),
            verb: 'Farm',
            title: `${token0.symbol} / ${token1.symbol}`,
            count: items.length,
            note: status === 'all' ? notRunningNote(scheduled, ended) : undefined,
            mine: staked > 0 ? `${staked} staked` : undefined,
            rewards: uniqueTokens(
                (open.length > 0 ? open : items).map((i) => getDisplayToken(i.rewardTokenInfo))
            ),
            apr: isLoadingStats
                ? undefined
                : formatAprRange(items.map((i) => statsByIncentiveId[i.incentiveId]?.aprPercent)),
        }
    }
    const isBusy = (isLoading && incentives.length === 0) || isLoadingOwnership

    if (asset) {
        // Read off the unfiltered list, so a pair whose farms all ended still has its page.
        const lead = incentives.find((i) => farmGroupKey(i) === asset)
        const items = groups.find((g) => g.key === asset)?.items ?? []
        return (
            <div className="space-y-4">
                <ProgramBackLink href="/earn?tab=lp-farming" label="All pairs" />
                {isBusy || (isLoading && !lead) ? (
                    <ProgramGroupPageSkeleton />
                ) : !lead ? (
                    <EmptyState
                        title="Pair not found"
                        description="No farm rewards this pair on the connected network."
                    />
                ) : (
                    <ProgramGroupPage
                        summary={summarize(lead, items)}
                        action={createButton}
                        filters={filters}
                        isLoadingMore={isLoading}
                        emptyText="No farm for this pair matches these filters. Try another status above."
                    >
                        {items.map((incentive) => (
                            <FarmProgramRow
                                key={incentive.incentiveId}
                                incentive={incentive}
                                stats={statsByIncentiveId[incentive.incentiveId]}
                                isLoadingStats={isLoadingStats}
                                rewardValueUsd={valueByIncentiveId[incentive.incentiveId]}
                                isStaked={stakedIncentiveIds.has(incentive.incentiveId)}
                                now={now}
                                onStake={withWallet(onStake)}
                                onUnstake={onUnstake}
                                onAddLiquidity={withWallet(onAddLiquidity)}
                            />
                        ))}
                    </ProgramGroupPage>
                )}
                <ConnectModal open={isConnectModalOpen} onOpenChange={setIsConnectModalOpen} />
            </div>
        )
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold sm:text-xl">Choose a pair to farm</h2>
                {createButton}
            </div>

            {isBusy ? (
                <ProgramGroupSkeleton />
            ) : incentives.length === 0 ? (
                <EmptyState
                    title="No mining farms yet"
                    description="Reward liquidity providers in any pool by funding the first farm."
                    action={createButton}
                />
            ) : (
                <div className="space-y-3" data-guide="earn-farm-list">
                    {groups.map(({ key, items }) => (
                        <ProgramGroupLink
                            key={key}
                            href={`/earn?tab=lp-farming&asset=${key}`}
                            {...summarize(items[0]!, items)}
                        />
                    ))}
                    {isLoading && <ProgramGroupSkeleton count={1} />}
                </div>
            )}
            <ConnectModal open={isConnectModalOpen} onOpenChange={setIsConnectModalOpen} />
        </div>
    )
}
