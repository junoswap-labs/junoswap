'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useAccount, useChainId } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Copy, ExternalLink, Maximize2, Plus, Settings2, Share2 } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { EmptyState } from '@/components/ui/empty-state'
import { PaginationControls } from '@/components/ui/pagination'
import { TokenIcon } from '@/components/ui/token-icon'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ConnectModal } from '@/components/web3/connect-modal'
import { useStakingPools } from '@/hooks/useStakingPools'
import { useStakingPoolActions, useClaimAllStaking } from '@/hooks/useStakingActions'
import { useStakingLots } from '@/hooks/useStakingLots'
import {
    Bone,
    ProgramBackLink,
    ProgramDetailSkeleton,
    ProgramGroupLink,
    ProgramGroupPage,
    ProgramGroupPageSkeleton,
    ProgramGroupSkeleton,
    ProgramRow,
    type ProgramGroupSummary,
    type ProgramMetric,
} from '@/components/earn/program-list'
import { FARM_STATUS_ICON, FarmStatusToggle } from '@/components/mining/farm-list-toolbar'
import { StakingCreatorPanel } from '@/components/earn/staking-creator-panel'
import { useOnTxSuccess } from '@/hooks/useOnTxSuccess'
import { useNowSeconds } from '@/hooks/useNowSeconds'
import { useTokenPriceMap } from '@/hooks/useTokenPriceMap'
import { getStakingRewards } from '@/lib/earn-programs'
import {
    DEFAULT_FARM_STATUS,
    FARM_STATUS_OPTIONS,
    clampPage,
    getTotalPages,
    paginate,
} from '@/services/mining/farm-list'
import {
    formatAprRange,
    groupPrograms,
    notRunningNote,
    stakingGroupKey,
    uniqueTokens,
} from '@/services/earn/program-groups'
import {
    filterStakingPools,
    getStakingApr,
    getStakingStatus,
    rewardPerSecond,
    sortStakingPools,
} from '@/services/staking/metrics'
import {
    formatDuration,
    formatDurationShort,
    formatRelativeTime,
    formatRelativeTimeShort,
} from '@/lib/duration'
import {
    formatAprPercent,
    formatExactAmount,
    formatRateAmount,
    formatRewardAmount,
} from '@/lib/format'
import { cn, formatAddress } from '@/lib/utils'
import { getChainMetadata } from '@/lib/wagmi'
import { formatBalance, formatTokenAmount, parseTokenAmount } from '@/lib/tokens'
import { toastError, toastSuccess } from '@/lib/toast'
import { txPhase } from '@/lib/tx-flow'
import { TxFlowDialog, actionStep, type TxStep } from '@/components/ui/tx-flow-dialog'
import { TxStageFlow, TxStageRecord } from '@/components/ui/tx-stage'
import type { FarmStatusFilter } from '@/types/earn'
import type { StakingPool, StakingPoolStatus } from '@/types/staking'
import type { Token } from '@/types/token'

const SECONDS_PER_DAY = 86_400
const LOTS_PER_PAGE = 4

function min(a: bigint, b: bigint): bigint {
    return a < b ? a : b
}

const STATUS_LABEL: Record<StakingPoolStatus, string> = {
    active: 'Running',
    pending: 'Scheduled',
    ended: 'Ended',
    closed: 'Closed',
}

function StatusBadge({ status }: { status: StakingPoolStatus }) {
    return (
        <Badge
            variant={status === 'active' ? 'default' : 'outline'}
            className="shrink-0 capitalize"
        >
            {STATUS_LABEL[status]}
        </Badge>
    )
}

function Metric({
    label,
    unit,
    value,
    sub,
    subHint,
    hint,
    accent,
}: {
    label: string
    unit?: string
    value: string
    sub?: string
    /** The exact figure behind an abbreviated `sub`, on hover. */
    subHint?: string
    hint?: string
    accent?: boolean
}) {
    return (
        <div className="min-w-0">
            <div
                className={cn(
                    'truncate text-[10px] uppercase tracking-wider text-muted-foreground',
                    hint && 'cursor-help underline decoration-dotted underline-offset-2'
                )}
                title={hint}
            >
                {label}
            </div>
            <div className="mt-1 flex items-baseline gap-1">
                <span
                    className={cn(
                        'truncate text-base font-bold tracking-tight',
                        accent && 'text-positive'
                    )}
                >
                    {value}
                </span>
                {unit && (
                    <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                        {unit}
                    </span>
                )}
            </div>
            {sub && (
                <div
                    className="mt-0.5 truncate font-mono text-xs text-muted-foreground"
                    title={subHint}
                >
                    {sub}
                </div>
            )}
        </div>
    )
}

type ManageMode = 'stake' | 'withdraw'

interface StakingActions {
    manage: (pool: StakingPool, mode: ManageMode) => void
    claim: (pools: StakingPool[]) => void
    creatorControls: (pool: StakingPool) => void
    isClaiming: boolean
}

/**
 * APR of a pool that is paying or about to; a finished epoch no longer has one. Undefined until
 * prices load.
 */
export function useStakingAprOf(): (pool: StakingPool, now: number) => number | null | undefined {
    const { priceMap, isLoading } = useTokenPriceMap(useChainId())
    return (pool, now) => {
        const status = getStakingStatus(pool.view, now)
        if (status === 'ended' || status === 'closed') return null
        if (isLoading) return undefined
        return getStakingApr(pool, {
            stakingUsd: priceMap.get(pool.view.stakingToken.toLowerCase()),
            rewardUsd: priceMap.get(pool.view.rewardsToken.toLowerCase()),
        })
    }
}

/**
 * Every dialog a staking row can open. They live above the rows because a full withdrawal or claim
 * can drop the row from its list, and the dialog still has to show the success frame.
 */
export function useStakingDialogs(pools: readonly StakingPool[]): {
    actions: StakingActions
    dialogs: React.ReactNode
} {
    const chainId = useChainId()
    const { isConnected } = useAccount()
    const queryClient = useQueryClient()
    const [managed, setManaged] = useState<StakingPool | null>(null)
    const [mode, setMode] = useState<ManageMode>('stake')
    const [creatorPool, setCreatorPool] = useState<StakingPool | null>(null)
    const [isConnectOpen, setIsConnectOpen] = useState(false)

    const batch = useClaimAllStaking()
    // Frozen at click: the claimed amounts read zero once balances refetch.
    const [claiming, setClaiming] = useState<StakingPool[]>([])
    const [isClaimOpen, setIsClaimOpen] = useState(false)
    // The write hook keeps reporting its last success, so a second claim tracks its own.
    const [claimDone, setClaimDone] = useState(false)
    const runClaim = (targets: readonly StakingPool[]) => {
        setClaimDone(false)
        batch.claimAll(targets.map((p) => p.address))
    }
    useOnTxSuccess(true, batch.isSuccess, batch.hash, () => {
        setClaimDone(true)
        toastSuccess('Rewards claimed')
        queryClient.invalidateQueries()
    })
    useEffect(() => {
        if (batch.error) toastError(batch.error)
    }, [batch.error])

    const claimSteps: TxStep[] =
        claiming.length === 0
            ? []
            : [
                  actionStep({
                      label:
                          claiming.length === 1
                              ? 'Claim rewards'
                              : `Claim from ${claiming.length} pools`,
                      flags: {
                          isPending: batch.isPending,
                          isConfirming: batch.isConfirming,
                          isSuccess: claimDone,
                          isError: !!batch.error,
                          error: batch.error,
                          hash: batch.hash,
                      },
                      run: () => runClaim(claiming),
                      renderStage: (phase) => (
                          <TxStageRecord
                              phase={phase}
                              chainId={chainId}
                              hash={batch.hash}
                              rows={claiming.map(
                                  (p) =>
                                      [
                                          `${p.stakingTokenInfo.symbol} pool`,
                                          `${formatTokenAmount(p.user.earned, p.rewardTokenInfo.decimals)} ${p.rewardTokenInfo.symbol}`,
                                      ] as const
                              )}
                          />
                      ),
                  }),
              ]

    // Keep the open dialog pointed at the freshly read pool, so balances update behind it.
    const fresh = (pool: StakingPool | null) =>
        pool ? (pools.find((p) => p.address === pool.address) ?? pool) : null

    return {
        actions: {
            manage: (pool, nextMode) => {
                if (!isConnected) {
                    setIsConnectOpen(true)
                    return
                }
                setMode(nextMode)
                setManaged(pool)
            },
            claim: (targets) => {
                setClaiming(targets)
                setIsClaimOpen(true)
                runClaim(targets)
            },
            creatorControls: setCreatorPool,
            isClaiming: batch.isPending || batch.isConfirming,
        },
        dialogs: (
            <>
                <TxFlowDialog
                    open={isClaimOpen}
                    onOpenChange={setIsClaimOpen}
                    title="Claim rewards"
                    steps={claimSteps}
                    chainId={chainId}
                />
                <ManagePoolDialog
                    pool={fresh(managed)}
                    initialMode={mode}
                    open={managed !== null}
                    onClose={() => setManaged(null)}
                    onSuccess={() => queryClient.invalidateQueries()}
                />
                <CreatorControlsDialog
                    pool={fresh(creatorPool)}
                    open={creatorPool !== null}
                    onClose={() => setCreatorPool(null)}
                    onSettled={() => queryClient.invalidateQueries()}
                />
                <ConnectModal open={isConnectOpen} onOpenChange={setIsConnectOpen} />
            </>
        ),
    }
}

/** `mine` swaps the terms of the pool for the figures of the viewer, as My Programs lists it. */
export function StakingProgramRow({
    pool,
    aprPercent,
    now,
    actions,
    mine = false,
}: {
    pool: StakingPool
    aprPercent: number | null | undefined
    now: number
    actions: StakingActions
    mine?: boolean
}) {
    const { address: account, isConnected } = useAccount()
    const chainId = useChainId()
    const { view, user, stakingTokenInfo, rewardTokenInfo } = pool
    const isCreator = !!account && account.toLowerCase() === view.creator.toLowerCase()
    const status = getStakingStatus(view, now)
    const isOver = status === 'ended' || status === 'closed'
    const perDay = rewardPerSecond(view, rewardTokenInfo.decimals) * SECONDS_PER_DAY
    // A cap is a limit a staker can actually hit, so the row says how close it is.
    const capPercent =
        view.maxStakingPower > 0n
            ? Number((view.totalSupply * 10_000n) / view.maxStakingPower) / 100
            : null
    // Share of the pool is what actually sets this account's cut of the daily reward.
    const sharePercent =
        user.balance > 0n && view.totalSupply > 0n
            ? Number((user.balance * 10_000n) / view.totalSupply) / 100
            : null

    const apr: ProgramMetric = {
        label: 'APR',
        value: formatAprPercent(aprPercent),
        sub: view.totalSupply === 0n && !isOver ? 'no stakers yet' : undefined,
        accent: aprPercent !== null,
        isLoading: aprPercent === undefined,
    }
    const schedule: ProgramMetric =
        status === 'active'
            ? { label: 'Ends', value: formatRelativeTimeShort(Number(view.periodFinish), now) }
            : status === 'pending'
              ? { label: 'Starts', value: formatRelativeTimeShort(Number(view.startTime), now) }
              : { label: 'Status', value: STATUS_LABEL[status] }
    const metrics: ProgramMetric[] = mine
        ? [
              {
                  label: 'Staked',
                  value: `${formatBalance(user.balance, stakingTokenInfo.decimals)} ${stakingTokenInfo.symbol}`,
                  sub: sharePercent === null ? undefined : `${sharePercent.toFixed(2)}% of pool`,
              },
              {
                  label: 'Unclaimed',
                  value: `${formatRewardAmount(user.earned, rewardTokenInfo.decimals)} ${rewardTokenInfo.symbol}`,
                  accent: user.earned > 0n,
              },
              apr,
              user.nextUnlockAt > 0n
                  ? {
                        label: 'Unlocks',
                        value: formatRelativeTimeShort(Number(user.nextUnlockAt), now),
                    }
                  : schedule,
          ]
        : [
              apr,
              {
                  label: 'Lock',
                  value:
                      view.lockDuration > 0n
                          ? formatDurationShort(Number(view.lockDuration))
                          : 'None',
              },
              {
                  label: 'Total staked',
                  value: formatBalance(view.totalSupply, stakingTokenInfo.decimals),
                  sub:
                      capPercent === null
                          ? undefined
                          : `${capPercent.toFixed(capPercent >= 10 ? 0 : 1)}% of cap`,
                  hint:
                      capPercent === null
                          ? undefined
                          : `${formatExactAmount(view.totalSupply, stakingTokenInfo.decimals)} of ${formatExactAmount(
                                view.maxStakingPower,
                                stakingTokenInfo.decimals
                            )} ${stakingTokenInfo.symbol} staked`,
              },
              schedule,
          ]

    return (
        <ProgramRow
            identity={
                <div className="flex min-w-0 items-center gap-3">
                    <TokenIcon
                        src={mine ? stakingTokenInfo.logo : rewardTokenInfo.logo}
                        symbol={mine ? stakingTokenInfo.symbol : rewardTokenInfo.symbol}
                        size="md"
                    />
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold">
                                {mine
                                    ? `Stake ${stakingTokenInfo.symbol}`
                                    : `Earn ${rewardTokenInfo.symbol}`}
                            </span>
                            <Link
                                href={`/earn/staking/${pool.address}?chain=${chainId}`}
                                title="Open pool full screen"
                                aria-label="Open pool full screen"
                                className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
                            >
                                <Maximize2 className="h-3.5 w-3.5" />
                            </Link>
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                            {mine
                                ? `Earn ${rewardTokenInfo.symbol}`
                                : isOver || perDay <= 0
                                  ? 'No rewards running'
                                  : `${formatRateAmount(perDay, rewardTokenInfo.symbol)} per day`}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                            By{' '}
                            <a
                                href={`${getChainMetadata(chainId).explorer}/address/${view.creator}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={view.creator}
                                className="font-mono hover:text-foreground"
                            >
                                {formatAddress(view.creator)}
                            </a>
                            {isCreator && ' (you)'}
                        </div>
                    </div>
                </div>
            }
            metrics={metrics}
            actions={
                <>
                    {user.earned > 0n && (
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={actions.isClaiming}
                            onClick={() => actions.claim([pool])}
                        >
                            Claim
                        </Button>
                    )}
                    {user.balance > 0n && (
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => actions.manage(pool, 'withdraw')}
                        >
                            Withdraw
                        </Button>
                    )}
                    {!isOver && (
                        <Button size="sm" onClick={() => actions.manage(pool, 'stake')}>
                            {isConnected ? 'Stake' : 'Connect Wallet'}
                        </Button>
                    )}
                    {/* Every creator action is only legal between epochs. */}
                    {isCreator && isOver && (
                        <Button
                            size="sm"
                            variant="outline"
                            title="Creator controls"
                            aria-label="Creator controls"
                            onClick={() => actions.creatorControls(pool)}
                        >
                            <Settings2 />
                        </Button>
                    )}
                </>
            }
        />
    )
}

/** Stake, withdraw and claim for one pool. Balances and allowance come from the lens read. */
function ManagePoolDialog({
    pool,
    initialMode,
    open,
    onClose,
    onSuccess,
}: {
    pool: StakingPool | null
    initialMode: ManageMode
    open: boolean
    onClose: () => void
    onSuccess: () => void
}) {
    const now = useNowSeconds()
    const chainId = useChainId()
    const [mode, setMode] = useState<ManageMode>(initialMode)
    const [amount, setAmount] = useState('')
    const actions = useStakingPoolActions(pool?.address, pool?.view.stakingToken)
    const [txOpen, setTxOpen] = useState(false)
    // useStakingPoolActions writes approve, stake and withdraw through one hook, so its
    // flags describe whichever call is in flight. These say which step owns them, and
    // carry a landed step past the point where the shared flags move on.
    const [flowKind, setFlowKind] = useState<'stake' | 'withdraw' | 'exit' | 'withdraw-lot'>(
        'stake'
    )
    // What the flow moves, fixed at click time: the input may be cleared, and exit and lot
    // withdrawals never read it.
    const [flowAmount, setFlowAmount] = useState(0n)
    const flowLot = useRef(0n)
    // The step before the main call, if any: an approval ahead of a stake, or a reward claim
    // ahead of a withdrawal so earnings land before the stake leaves.
    const [flowPrep, setFlowPrep] = useState<'approve' | 'claim' | null>(null)
    const [prepDone, setPrepDone] = useState(false)
    const [flowReward, setFlowReward] = useState(0n)
    const [mainDone, setMainDone] = useState(false)
    const { lots } = useStakingLots(pool?.address, open)
    const [lotPage, setLotPage] = useState(1)
    const lotPages = getTotalPages(lots.length, LOTS_PER_PAGE)
    const safeLotPage = clampPage(lotPage, lotPages)
    const pagedLots = paginate(lots, safeLotPage, LOTS_PER_PAGE)

    useEffect(() => {
        if (!open) return
        setMode(initialMode)
        setAmount('')
        setLotPage(1)
        queuedMain.current = null
        setPrepDone(false)
        setMainDone(false)
    }, [open, pool?.address, initialMode])

    // One click: the prep step carries the call it was for, so the wallet asks twice but the
    // user never has to come back and press the button again.
    const queuedMain = useRef<(() => void) | null>(null)

    useOnTxSuccess(open, actions.isSuccess, actions.hash, () => {
        const queued = queuedMain.current
        queuedMain.current = null
        if (queued) {
            setPrepDone(true)
            queued()
            return
        }
        setMainDone(true)
        toastSuccess('Transaction confirmed')
        // The tx dialog owns the success frame and closes from its Done button.
        onSuccess()
    })

    useEffect(() => {
        if (actions.error) toastError(actions.error)
    }, [actions.error])

    if (!pool) return null

    const decimals = pool.stakingTokenInfo.decimals
    // Nothing staked means there is nothing to withdraw, so that side is not offered.
    const canWithdraw = pool.user.balance > 0n
    const activeMode = canWithdraw ? mode : 'stake'
    // A capped pool refuses anything past its remaining power, so the cap bounds the input the
    // same way the wallet balance does — the amount can never be one the chain would reject.
    const capped = pool.view.maxStakingPower > 0n
    const room = capped
        ? min(pool.user.stakingBalance, pool.view.remainingStakingPower)
        : pool.user.stakingBalance
    const max = activeMode === 'stake' ? room : pool.user.withdrawable
    const parsed = amount ? parseTokenAmount(amount, decimals) : 0n
    const needsApproval =
        activeMode === 'stake' && parsed > 0n && pool.user.stakingAllowance < parsed
    const isBusy = actions.isPending || actions.isConfirming
    const locked = pool.user.balance - pool.user.withdrawable

    const label = () => {
        if (parsed <= 0n) return 'Enter an amount'
        if (parsed > max) {
            if (activeMode === 'withdraw') return 'Still locked'
            return capped && pool.view.remainingStakingPower < pool.user.stakingBalance
                ? 'Over the pool cap'
                : 'Insufficient balance'
        }
        if (needsApproval) return `Approve & Stake`
        if (activeMode === 'stake') return 'Stake'
        return pool.user.earned > 0n ? 'Claim & Withdraw' : 'Withdraw'
    }

    const sharedFlags = {
        isPending: actions.isPending,
        isConfirming: actions.isConfirming,
        isError: !!actions.error,
        error: actions.error,
        hash: actions.hash,
    }
    const poolSide = {
        kind: 'contract' as const,
        label: `${pool.stakingTokenInfo.symbol} pool`,
        address: pool.address,
        amount: 'Staked',
    }
    const tokenSide = {
        kind: 'token' as const,
        token: pool.stakingTokenInfo,
        amount: formatTokenAmount(flowAmount, decimals),
    }
    const runMain = (kind: typeof flowKind, value: bigint) => {
        if (kind === 'stake') actions.stake(value)
        else if (kind === 'withdraw') actions.withdraw(value)
        else if (kind === 'exit') actions.exit()
        else actions.withdrawFrom(flowLot.current, value)
    }
    const runPrep = (prep: 'approve' | 'claim', kind: typeof flowKind, value: bigint) => {
        queuedMain.current = () => runMain(kind, value)
        if (prep === 'approve') actions.approve()
        else actions.claim()
    }
    const startFlow = (kind: typeof flowKind, value: bigint, approve = false) => {
        // exit() already pays out rewards, so only the plain withdrawals get a claim first.
        const prep = approve
            ? 'approve'
            : kind !== 'stake' && kind !== 'exit' && pool.user.earned > 0n
              ? 'claim'
              : null
        setFlowKind(kind)
        setFlowAmount(value)
        setFlowReward(pool.user.earned)
        setFlowPrep(prep)
        setPrepDone(false)
        setMainDone(false)
        setTxOpen(true)
        if (prep) runPrep(prep, kind, value)
        else runMain(kind, value)
    }
    const MAIN_LABEL: Record<typeof flowKind, string> = {
        stake: 'Stake',
        withdraw: 'Withdraw',
        exit: pool.user.earned > 0n ? 'Withdraw all & claim' : 'Withdraw all',
        'withdraw-lot': 'Withdraw deposit',
    }
    const txSteps: TxStep[] = []
    if (flowPrep === 'approve') {
        txSteps.push({
            label: `Approve ${pool.stakingTokenInfo.symbol}`,
            phase: prepDone ? 'success' : txPhase(sharedFlags),
            hash: prepDone ? undefined : actions.hash,
            error: actions.error,
            run: () => runPrep('approve', flowKind, flowAmount),
            renderStage: (phase) => (
                <TxStageFlow
                    phase={phase}
                    chainId={chainId}
                    from={{ kind: 'token', token: pool.stakingTokenInfo, amount: 'Wallet' }}
                    to={{ ...poolSide, amount: 'Unlimited' }}
                />
            ),
        })
    }
    if (flowPrep === 'claim') {
        txSteps.push({
            label: `Claim ${pool.rewardTokenInfo.symbol} rewards`,
            phase: prepDone ? 'success' : txPhase(sharedFlags),
            hash: prepDone ? undefined : actions.hash,
            error: actions.error,
            run: () => runPrep('claim', flowKind, flowAmount),
            renderStage: (phase) => (
                <TxStageFlow
                    phase={phase}
                    chainId={chainId}
                    hash={prepDone ? undefined : actions.hash}
                    from={{ ...poolSide, amount: 'Earned' }}
                    to={{
                        kind: 'token',
                        token: pool.rewardTokenInfo,
                        amount: formatTokenAmount(flowReward, pool.rewardTokenInfo.decimals),
                    }}
                />
            ),
        })
    }
    txSteps.push({
        label: MAIN_LABEL[flowKind],
        phase: mainDone ? 'success' : flowPrep && !prepDone ? 'idle' : txPhase(sharedFlags),
        hash: flowPrep && !prepDone ? undefined : actions.hash,
        error: actions.error,
        run: () => runMain(flowKind, flowAmount),
        renderStage: (phase) => (
            <TxStageFlow
                phase={phase}
                chainId={chainId}
                hash={actions.hash}
                from={flowKind === 'stake' ? tokenSide : poolSide}
                to={flowKind === 'stake' ? poolSide : tokenSide}
            />
        ),
    })

    return (
        <>
            <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
                <DialogContent className="sm:max-w-md bg-card/95 backdrop-blur-md border-border/50">
                    <DialogHeader>
                        <DialogTitle className="text-lg">
                            {pool.stakingTokenInfo.symbol} pool
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                        {canWithdraw && (
                            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/30 p-1">
                                {(['stake', 'withdraw'] as const).map((m) => (
                                    <button
                                        key={m}
                                        type="button"
                                        onClick={() => {
                                            setMode(m)
                                            setAmount('')
                                            setLotPage(1)
                                        }}
                                        className={`rounded-lg py-1.5 text-sm font-medium capitalize transition-colors ${
                                            mode === m
                                                ? 'bg-background text-foreground'
                                                : 'text-muted-foreground'
                                        }`}
                                    >
                                        {m}
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="space-y-2">
                            <div className="flex items-baseline justify-between">
                                <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                                    Amount
                                </Label>
                                <button
                                    type="button"
                                    className="text-xs text-muted-foreground hover:text-foreground"
                                    onClick={() => setAmount(formatTokenAmount(max, decimals))}
                                >
                                    {activeMode === 'stake'
                                        ? capped &&
                                          pool.view.remainingStakingPower < pool.user.stakingBalance
                                            ? 'Cap room'
                                            : 'Balance'
                                        : 'Unlocked'}
                                    : {formatBalance(max, decimals)}
                                </button>
                            </div>
                            <Input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                placeholder="0.0"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                            />
                        </div>

                        {activeMode === 'withdraw' && pool.user.withdrawable > 0n && (
                            <Button
                                variant="outline"
                                className="w-full"
                                disabled={isBusy}
                                onClick={() => startFlow('exit', pool.user.withdrawable)}
                            >
                                Withdraw all
                                {pool.user.earned > 0n ? ' & claim' : ''} (
                                {formatBalance(pool.user.withdrawable, decimals)}{' '}
                                {pool.stakingTokenInfo.symbol})
                            </Button>
                        )}

                        {activeMode === 'withdraw' && locked > 0n && (
                            <p className="rounded-xl bg-muted/30 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                                {formatBalance(locked, decimals)} {pool.stakingTokenInfo.symbol} is
                                still locked
                                {pool.user.nextUnlockAt > 0n
                                    ? `, unlocking ${formatRelativeTime(Number(pool.user.nextUnlockAt), now)}`
                                    : ''}
                                . Claiming rewards is never locked.
                            </p>
                        )}

                        <Button
                            className="w-full"
                            size="lg"
                            disabled={isBusy || parsed <= 0n || parsed > max}
                            isLoading={isBusy}
                            onClick={() => startFlow(activeMode, parsed, needsApproval)}
                        >
                            {label()}
                        </Button>

                        {activeMode === 'withdraw' && lots.length > 0 && (
                            <div className="space-y-2">
                                <div className="flex items-baseline justify-between">
                                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                                        Your deposits
                                    </Label>
                                    <span
                                        className="text-[11px] text-muted-foreground"
                                        title="Every stake is its own lot with its own unlock time, so a later deposit never re-locks an earlier one."
                                    >
                                        {lots.length} lot{lots.length === 1 ? '' : 's'}
                                    </span>
                                </div>
                                <div className="space-y-1">
                                    {pagedLots.map((lot) => {
                                        const unlocked = lot.unlockAt <= now
                                        return (
                                            <div
                                                key={lot.index}
                                                className="flex items-center justify-between gap-2 rounded-xl bg-muted/20 px-3 py-2 text-xs"
                                            >
                                                <div className="min-w-0">
                                                    <div className="font-medium tabular-nums">
                                                        {formatBalance(lot.amount, decimals)}{' '}
                                                        {pool.stakingTokenInfo.symbol}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        {unlocked
                                                            ? 'unlocked'
                                                            : `unlocks ${formatRelativeTime(lot.unlockAt, now)}`}
                                                    </div>
                                                </div>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={!unlocked || isBusy}
                                                    onClick={() => {
                                                        flowLot.current = BigInt(lot.index)
                                                        startFlow('withdraw-lot', lot.amount)
                                                    }}
                                                >
                                                    Withdraw
                                                </Button>
                                            </div>
                                        )
                                    })}
                                </div>
                                {lotPages > 1 && (
                                    <PaginationControls
                                        currentPage={safeLotPage}
                                        totalPages={lotPages}
                                        onPageChange={setLotPage}
                                    />
                                )}
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Its own Radix root, outside this one, so the two modals don't fight over focus. */}
            <TxFlowDialog
                open={txOpen}
                onOpenChange={setTxOpen}
                title={`${pool.stakingTokenInfo.symbol} pool`}
                steps={txSteps}
                chainId={chainId}
                onDone={onClose}
            />
        </>
    )
}

function CreatorControlsDialog({
    pool,
    open,
    onClose,
    onSettled,
}: {
    pool: StakingPool | null
    open: boolean
    onClose: () => void
    onSettled: () => void
}) {
    if (!pool) return null
    return (
        <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto bg-card/95 backdrop-blur-md border-border/50">
                <DialogHeader>
                    <DialogTitle className="text-lg">
                        {pool.stakingTokenInfo.symbol} pool · creator
                    </DialogTitle>
                </DialogHeader>
                <StakingCreatorPanel pool={pool} onSettled={onSettled} />
            </DialogContent>
        </Dialog>
    )
}

export function AddressRow({
    label,
    address,
    chainId,
}: {
    label: string
    address: string
    chainId: number
}) {
    const [copied, setCopied] = useState(false)
    const copy = () => {
        navigator.clipboard.writeText(address)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }
    return (
        <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className="flex items-center gap-4">
                <span className="font-mono text-xs">{formatAddress(address)}</span>
                <button
                    type="button"
                    onClick={copy}
                    title="Copy address"
                    aria-label={`Copy ${label} address`}
                    className="relative after:absolute after:inset-x-0 -m-2 p-2 text-muted-foreground transition-colors after:-inset-y-[7px] hover:text-foreground"
                >
                    {copied ? (
                        <Check className="h-3.5 w-3.5 text-positive" />
                    ) : (
                        <Copy className="h-3.5 w-3.5" />
                    )}
                </button>
                <a
                    href={`${getChainMetadata(chainId).explorer}/address/${address}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="View on explorer"
                    aria-label={`View ${label} on explorer`}
                    className="relative after:absolute after:inset-x-0 -m-2 p-2 text-muted-foreground transition-colors after:-inset-y-[7px] hover:text-foreground"
                >
                    <ExternalLink className="h-3.5 w-3.5" />
                </a>
            </span>
        </div>
    )
}

function StatTile({
    label,
    value,
    unit,
    sub,
}: {
    label: string
    value: React.ReactNode
    unit?: string
    sub?: string
}) {
    return (
        <div className="rounded-2xl border border-border/50 bg-card/60 p-4">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {label}
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
                <span className="truncate text-2xl font-bold tracking-tight">{value}</span>
                {unit && (
                    <span className="shrink-0 text-xs font-medium text-muted-foreground">
                        {unit}
                    </span>
                )}
            </div>
            {sub && <div className="mt-1 truncate text-xs text-muted-foreground">{sub}</div>}
        </div>
    )
}

const formatDate = (seconds: bigint) =>
    new Date(Number(seconds) * 1000).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
    })

/** The shareable full-screen view of one pool: the same actions as the card, given room to read. */
function PoolDetail({
    pool,
    aprPercent,
    now,
    actions,
}: {
    pool: StakingPool
    aprPercent: number | null | undefined
    now: number
    actions: StakingActions
}) {
    const { address: account, isConnected } = useAccount()
    const chainId = useChainId()
    const { view, user, stakingTokenInfo, rewardTokenInfo } = pool
    const status = getStakingStatus(view, now)
    const isCreator = !!account && account.toLowerCase() === view.creator.toLowerCase()
    const canManagePool = status === 'ended' || status === 'closed'
    const perDay = rewardPerSecond(view, rewardTokenInfo.decimals) * SECONDS_PER_DAY
    const end = Number(view.periodFinish)
    // startTime 0 means the pool started on creation, so the epoch begins one duration before it ends.
    const start = view.startTime > 0n ? Number(view.startTime) : end - Number(view.rewardsDuration)
    const epochPercent =
        end > start ? Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)) : 0
    const capPercent =
        view.maxStakingPower > 0n
            ? Number((view.totalSupply * 10_000n) / view.maxStakingPower) / 100
            : null
    const sharePercent =
        user.balance > 0n && view.totalSupply > 0n
            ? Number((user.balance * 10_000n) / view.totalSupply) / 100
            : null
    const timeLeft =
        status === 'active'
            ? `Ends ${formatRelativeTime(end, now)}`
            : status === 'pending'
              ? `Starts ${formatRelativeTime(start, now)}`
              : STATUS_LABEL[status]

    const copyLink = () => {
        navigator.clipboard.writeText(window.location.href)
        toastSuccess('Link copied')
    }

    return (
        <div className="space-y-6">
            <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-card/60 p-6 sm:p-8">
                <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
                <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                        <div className="flex shrink-0 items-end">
                            <TokenIcon
                                src={stakingTokenInfo.logo}
                                symbol={stakingTokenInfo.symbol}
                                size="xl"
                            />
                            <TokenIcon
                                src={rewardTokenInfo.logo}
                                symbol={rewardTokenInfo.symbol}
                                size="md"
                                className="-ml-6 ring-4 ring-background"
                            />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="break-words text-xl font-bold tracking-tight sm:text-3xl">
                                    Stake {stakingTokenInfo.symbol}
                                </h1>
                                <StatusBadge status={status} />
                            </div>
                            <div className="mt-1 text-sm text-muted-foreground">
                                Earn {rewardTokenInfo.symbol} · {timeLeft}
                            </div>
                            <div className="mt-1 text-sm text-muted-foreground">
                                Created by{' '}
                                <a
                                    href={`${getChainMetadata(chainId).explorer}/address/${view.creator}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={view.creator}
                                    className="font-mono hover:text-foreground"
                                >
                                    {formatAddress(view.creator)}
                                </a>
                                {isCreator && ' (you)'}
                            </div>
                        </div>
                    </div>
                    <Button
                        variant="outline"
                        className="shrink-0 self-start sm:self-center"
                        onClick={copyLink}
                    >
                        <Share2 />
                        Share
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile
                    label="APR"
                    value={
                        aprPercent === undefined ? (
                            <Bone className="h-8 w-20" />
                        ) : (
                            formatAprPercent(aprPercent)
                        )
                    }
                    sub={view.totalSupply === 0n ? 'no stakers yet' : undefined}
                />
                <StatTile
                    label="Total staked"
                    value={formatBalance(view.totalSupply, stakingTokenInfo.decimals)}
                    unit={stakingTokenInfo.symbol}
                    sub={
                        capPercent === null
                            ? 'no cap'
                            : `${capPercent.toFixed(capPercent >= 10 ? 0 : 1)}% of ${formatBalance(view.maxStakingPower, stakingTokenInfo.decimals)} cap`
                    }
                />
                <StatTile
                    label="Daily reward"
                    value={perDay > 0 ? formatRateAmount(perDay) : '—'}
                    unit={rewardTokenInfo.symbol}
                />
                <StatTile
                    label="Lock"
                    value={
                        view.lockDuration > 0n ? formatDuration(Number(view.lockDuration)) : 'None'
                    }
                    sub={view.lockDuration > 0n ? 'per deposit' : 'withdraw any time'}
                />
            </div>

            <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
                <div className="space-y-6">
                    <Card>
                        <CardContent className="space-y-4 p-5">
                            <div className="flex items-baseline justify-between">
                                <h2 className="font-semibold">Reward epoch #{pool.epoch}</h2>
                                <span className="text-sm text-muted-foreground">{timeLeft}</span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-muted/50">
                                <div
                                    className="h-full rounded-full bg-primary transition-all"
                                    style={{ width: `${epochPercent}%` }}
                                />
                            </div>
                            <div className="flex justify-between text-xs text-muted-foreground">
                                <span>{formatDate(BigInt(start))}</span>
                                <span>{formatDate(view.periodFinish)}</span>
                            </div>
                            {capPercent !== null && (
                                <div className="space-y-1.5 pt-2">
                                    <div className="flex justify-between text-xs text-muted-foreground">
                                        <span>Staking cap</span>
                                        <span>{capPercent.toFixed(1)}% filled</span>
                                    </div>
                                    <div className="h-2 overflow-hidden rounded-full bg-muted/50">
                                        <div
                                            className="h-full rounded-full bg-primary/70"
                                            style={{ width: `${Math.min(100, capPercent)}%` }}
                                        />
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-5">
                            <h2 className="mb-1 font-semibold">Contracts</h2>
                            <div className="divide-y divide-border/50">
                                <AddressRow label="Pool" address={pool.address} chainId={chainId} />
                                <AddressRow
                                    label={`${stakingTokenInfo.symbol} (stake)`}
                                    address={view.stakingToken}
                                    chainId={chainId}
                                />
                                <AddressRow
                                    label={`${rewardTokenInfo.symbol} (reward)`}
                                    address={view.rewardsToken}
                                    chainId={chainId}
                                />
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <Card className="h-fit lg:sticky lg:top-24">
                    <CardContent className="space-y-5 p-5">
                        <h2 className="font-semibold">Your position</h2>
                        <div className="grid grid-cols-2 gap-4">
                            <Metric
                                label="Staked"
                                unit={stakingTokenInfo.symbol}
                                value={formatBalance(user.balance, stakingTokenInfo.decimals)}
                                sub={
                                    sharePercent === null
                                        ? 'nothing staked yet'
                                        : `${sharePercent.toFixed(2)}% of the pool`
                                }
                                accent={user.balance > 0n}
                            />
                            <Metric
                                label="Earned"
                                unit={rewardTokenInfo.symbol}
                                value={formatRewardAmount(user.earned, rewardTokenInfo.decimals)}
                                accent={user.earned > 0n}
                            />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Button
                                variant={status === 'active' ? 'default' : 'outline'}
                                onClick={() => actions.manage(pool, 'stake')}
                            >
                                {isConnected ? 'Stake / Withdraw' : 'Connect Wallet'}
                            </Button>
                            {isConnected && user.earned > 0n && (
                                <Button
                                    variant="outline"
                                    isLoading={actions.isClaiming}
                                    onClick={() => actions.claim([pool])}
                                >
                                    Claim rewards
                                </Button>
                            )}
                            {isCreator && canManagePool && (
                                <Button
                                    variant="outline"
                                    onClick={() => actions.creatorControls(pool)}
                                >
                                    <Settings2 />
                                    Creator controls
                                </Button>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}

/** Staking programs grouped by the token they take: pick a token, then one of its programs. */
export function StakingPools({
    onCreate,
    asset,
}: {
    onCreate: () => void
    /** The token whose page is open; null lists every token. */
    asset: string | null
}) {
    const now = useNowSeconds()
    const { pools, isLoading } = useStakingPools()
    const aprOf = useStakingAprOf()
    const { actions, dialogs } = useStakingDialogs(pools)
    const [filter, setFilter] = useState<FarmStatusFilter>(DEFAULT_FARM_STATUS)

    const groups = useMemo(
        () =>
            groupPrograms(
                sortStakingPools(filterStakingPools(pools, filter, now), now),
                stakingGroupKey
            ),
        [pools, filter, now]
    )

    const summarize = (token: Token, items: readonly StakingPool[]): ProgramGroupSummary => {
        const staked = items.reduce((sum, p) => sum + p.user.balance, 0n)
        const scheduled = filterStakingPools(items, 'upcoming', now)
        const ended = filterStakingPools(items, 'ended', now)
        const open = items.filter((p) => !ended.includes(p))
        return {
            icon: <TokenIcon src={token.logo} symbol={token.symbol} size="md" />,
            verb: 'Stake',
            title: token.symbol,
            count: items.length,
            note: filter === 'all' ? notRunningNote(scheduled.length, ended.length) : undefined,
            mine:
                staked > 0n
                    ? `${formatBalance(staked, token.decimals)} ${token.symbol} staked`
                    : undefined,
            rewards: uniqueTokens((open.length > 0 ? open : items).map((p) => p.rewardTokenInfo)),
            apr: items.some((p) => aprOf(p, now) === undefined)
                ? undefined
                : formatAprRange(items.map((p) => aprOf(p, now))),
        }
    }

    const createButton = (
        <Button variant="outline" aria-label="Create Program" onClick={onCreate}>
            <Plus />
            <span>
                Create<span className="hidden sm:inline"> Program</span>
            </span>
        </Button>
    )

    if (asset) {
        // Read off the unfiltered list, so a token whose programs all ended still has its page.
        const token = pools.find((p) => stakingGroupKey(p) === asset)?.stakingTokenInfo
        const items = groups.find((g) => g.key === asset)?.items ?? []
        const countOf = (key: FarmStatusFilter) =>
            filterStakingPools(pools, key, now).filter((p) => stakingGroupKey(p) === asset).length
        return (
            <div className="space-y-4">
                <ProgramBackLink href="/earn?tab=token-staking" label="All tokens" />
                {isLoading ? (
                    <ProgramGroupPageSkeleton />
                ) : !token ? (
                    <EmptyState
                        title="Token not found"
                        description="No staking program takes this token on the connected network."
                    />
                ) : (
                    <ProgramGroupPage
                        summary={summarize(token, items)}
                        action={createButton}
                        filters={
                            <FarmStatusToggle
                                value={filter}
                                options={FARM_STATUS_OPTIONS}
                                icons={FARM_STATUS_ICON}
                                counts={{
                                    all: countOf('all'),
                                    active: countOf('active'),
                                    upcoming: countOf('upcoming'),
                                    ended: countOf('ended'),
                                }}
                                onChange={setFilter}
                                ariaLabel="Filter by status"
                            />
                        }
                        emptyText="No program for this token matches this filter. Try another status above."
                    >
                        {items.map((pool) => (
                            <StakingProgramRow
                                key={pool.address}
                                pool={pool}
                                aprPercent={aprOf(pool, now)}
                                now={now}
                                actions={actions}
                            />
                        ))}
                    </ProgramGroupPage>
                )}
                {dialogs}
            </div>
        )
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold sm:text-xl">Choose a token to stake</h2>
                {createButton}
            </div>
            {isLoading ? (
                <ProgramGroupSkeleton />
            ) : pools.length === 0 ? (
                <EmptyState
                    title="No staking pools yet"
                    description="Open the first pool: pick a token to stake, a reward and a schedule."
                    action={createButton}
                />
            ) : (
                <div className="space-y-3">
                    {groups.map(({ key, items }) => (
                        <ProgramGroupLink
                            key={key}
                            href={`/earn?tab=token-staking&asset=${key}`}
                            {...summarize(items[0]!.stakingTokenInfo, items)}
                        />
                    ))}
                </div>
            )}
            {dialogs}
        </div>
    )
}

/** One pool as the shareable full-screen page. */
export function StakingPoolScreen({ poolAddress }: { poolAddress: string }) {
    const isDeployed = !!getStakingRewards(useChainId())
    const now = useNowSeconds()
    const { pools, isLoading } = useStakingPools()
    const aprOf = useStakingAprOf()
    const { actions, dialogs } = useStakingDialogs(pools)
    const pool = pools.find((p) => p.address.toLowerCase() === poolAddress.toLowerCase())

    return (
        <div className="space-y-4">
            <ProgramBackLink
                href={`/earn?tab=token-staking${pool ? `&asset=${stakingGroupKey(pool)}` : ''}`}
                label={pool ? `${pool.stakingTokenInfo.symbol} programs` : 'All tokens'}
            />
            {pool ? (
                <PoolDetail pool={pool} aprPercent={aprOf(pool, now)} now={now} actions={actions} />
            ) : isLoading ? (
                <ProgramDetailSkeleton />
            ) : (
                <EmptyState
                    title={isDeployed ? 'Pool not found' : 'Not available'}
                    description={
                        isDeployed
                            ? 'This pool was not found on the connected network.'
                            : 'Token staking is not available on this chain.'
                    }
                />
            )}
            {dialogs}
        </div>
    )
}
