'use client'

import { Suspense, useCallback, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Info } from 'lucide-react'
import { useChainId } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PoolsList } from '@/components/positions/pools'
import { AddLiquidityDialog } from '@/components/positions/add-liquidity-dialog'
import {
    CreateFarmDialog,
    FarmUnstakeDialog,
    MiningFarms,
    MyFarms,
    StakeDialog,
    UnstakeDialog,
} from '@/components/mining'
import { CreateEarnProgramDialog } from '@/components/earn/create-earn-program-dialog'
import { CreateStakingPoolDialog } from '@/components/earn/create-staking-pool-dialog'
import { MyPrograms } from '@/components/earn/my-programs'
import { Bone, ProgramGroupSkeleton } from '@/components/earn/program-list'
import { StakingPools } from '@/components/earn/staking-pools'
import { EmptyState } from '@/components/ui/empty-state'
import { useWalletReady } from '@/hooks/useWalletReady'
import { getAvailablePrograms, getStakingRewards, type EarnProgram } from '@/lib/earn-programs'
import { cn } from '@/lib/utils'
import { incentiveToPoolData } from '@/services/mining/incentives'
import type { Incentive, StakedPosition, V3PoolData } from '@/types/earn'

const TABS = [
    { value: 'liquidity', label: 'Liquidity' },
    { value: 'lp-farming', label: 'LP Farming', short: 'Farming' },
    { value: 'token-staking', label: 'Token Staking', short: 'Staking' },
    { value: 'my-programs', label: 'My Programs' },
] as const

type TabValue = (typeof TABS)[number]['value']

/** A tab still waiting on its contracts stays visible, marked "Soon" rather than hidden. */
function isTabReady(tab: TabValue, chainId: number) {
    if (tab === 'lp-farming') return getAvailablePrograms(chainId).length > 0
    if (tab === 'token-staking') return !!getStakingRewards(chainId)
    if (tab === 'my-programs')
        return getAvailablePrograms(chainId).length > 0 || !!getStakingRewards(chainId)
    return true
}

function ComingSoon({ label }: { label: string }) {
    return (
        <EmptyState
            title="Coming soon"
            description={`${label} is not live on this network yet. Switch to a supported network to use it today — it is on the way here.`}
        />
    )
}

function EarnContent() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const chainId = useChainId()
    const tabParam = searchParams.get('tab')
    const tab: TabValue = TABS.some((t) => t.value === tabParam)
        ? (tabParam as TabValue)
        : 'liquidity'
    const farmingReady = isTabReady('lp-farming', chainId)
    const stakingReady = isTabReady('token-staking', chainId)
    // A token or pair opens as its own page, without the tabs above it.
    const asset = searchParams.get('asset')
    const isAssetPage =
        !!asset &&
        ((tab === 'lp-farming' && farmingReady) || (tab === 'token-staking' && stakingReady))
    const [createProgram, setCreateProgram] = useState<EarnProgram>('v3')

    const [selectedIncentive, setSelectedIncentive] = useState<Incentive | null>(null)
    const [selectedStakedPosition, setSelectedStakedPosition] = useState<StakedPosition | null>(
        null
    )

    const [isAddLiquidityOpen, setIsAddLiquidityOpen] = useState(false)
    const [addLiquidityPool, setAddLiquidityPool] = useState<V3PoolData | null>(null)
    const [isStakeDialogOpen, setIsStakeDialogOpen] = useState(false)
    const [isUnstakeDialogOpen, setIsUnstakeDialogOpen] = useState(false)
    const [isProgramPickerOpen, setIsProgramPickerOpen] = useState(false)
    const [isCreateFarmOpen, setIsCreateFarmOpen] = useState(false)
    const [isCreateStakingPoolOpen, setIsCreateStakingPoolOpen] = useState(false)
    const [unstakeFarm, setUnstakeFarm] = useState<Incentive | null>(null)
    const [isFarmUnstakeOpen, setIsFarmUnstakeOpen] = useState(false)

    const queryClient = useQueryClient()
    const bumpRefresh = useCallback(() => {
        queryClient.invalidateQueries()
    }, [queryClient])

    const openAddLiquidity = (pool?: V3PoolData) => {
        setAddLiquidityPool(pool ?? null)
        setIsAddLiquidityOpen(true)
    }
    const openStakeDialog = (incentive: Incentive) => {
        setSelectedIncentive(incentive)
        setIsStakeDialogOpen(true)
    }
    const openUnstakeDialog = (staked: StakedPosition) => {
        setSelectedStakedPosition(staked)
        setIsUnstakeDialogOpen(true)
    }
    const openFarmUnstakeDialog = (incentive: Incentive) => {
        setUnstakeFarm(incentive)
        setIsFarmUnstakeOpen(true)
    }
    const pickProgram = (id: EarnProgram | 'v2') => {
        setIsProgramPickerOpen(false)
        if (id === 'v2') {
            setIsCreateStakingPoolOpen(true)
            return
        }
        setCreateProgram(id)
        setIsCreateFarmOpen(true)
    }

    return (
        <div className="flex min-h-screen items-start justify-center p-4 pt-8">
            <div className="w-full max-w-5xl space-y-4">
                <Tabs
                    value={tab}
                    onValueChange={(next) => router.replace(`/earn?tab=${next}`, { scroll: false })}
                >
                    <div
                        className={cn(
                            'flex items-center justify-between gap-2 border-b border-border/50',
                            isAssetPage && 'hidden'
                        )}
                    >
                        <TabsList className="w-full justify-start gap-1.5 overflow-x-auto min-[360px]:gap-2.5 sm:gap-4 [scrollbar-width:none]">
                            {TABS.map((t) => (
                                <TabsTrigger
                                    key={t.value}
                                    value={t.value}
                                    data-guide={`earn-tab-${t.value}`}
                                    className={cn(
                                        'shrink-0 whitespace-nowrap rounded-none border-b-2 border-transparent px-0 pb-3 text-[11px] min-[360px]:text-[13px] sm:px-1 sm:text-base data-[state=active]:border-primary',
                                        t.value === 'my-programs' && 'sm:ml-auto'
                                    )}
                                >
                                    {'short' in t ? (
                                        <>
                                            <span className="sm:hidden">{t.short}</span>
                                            <span className="hidden sm:inline">{t.label}</span>
                                        </>
                                    ) : (
                                        t.label
                                    )}
                                    {!isTabReady(t.value, chainId) && (
                                        <>
                                            {/* A dot on a phone, where the pill would push the last tab off screen. */}
                                            <span
                                                aria-label="Soon"
                                                className="ml-1 h-1.5 w-1.5 rounded-full bg-muted-foreground/60 sm:hidden"
                                            />
                                            <span className="ml-1.5 hidden rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:inline">
                                                Soon
                                            </span>
                                        </>
                                    )}
                                </TabsTrigger>
                            ))}
                        </TabsList>
                        <Link
                            href="/learn/staking"
                            title="How the earn programs differ"
                            aria-label="How the earn programs differ"
                            className="relative mb-2 shrink-0 rounded-full p-1.5 after:absolute after:-inset-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                            <Info className="h-4 w-4" />
                        </Link>
                    </div>

                    <TabsContent value="liquidity">
                        <PoolsList onAddLiquidity={openAddLiquidity} />
                    </TabsContent>

                    <TabsContent value="lp-farming">
                        {farmingReady ? (
                            <MiningFarms
                                // Only the page of one asset has filters; leaving it drops them.
                                key={asset ?? 'all'}
                                onStake={openStakeDialog}
                                onUnstake={openFarmUnstakeDialog}
                                onAddLiquidity={(incentive) =>
                                    openAddLiquidity(incentiveToPoolData(incentive))
                                }
                                onCreate={() => setIsProgramPickerOpen(true)}
                                asset={asset}
                            />
                        ) : (
                            <ComingSoon label="LP Farming" />
                        )}
                    </TabsContent>

                    <TabsContent value="token-staking">
                        {stakingReady ? (
                            <StakingPools
                                key={asset ?? 'all'}
                                onCreate={() => setIsProgramPickerOpen(true)}
                                asset={asset}
                            />
                        ) : (
                            <ComingSoon label="Token Staking" />
                        )}
                    </TabsContent>

                    <TabsContent value="my-programs" className="space-y-8">
                        {isTabReady('my-programs', chainId) ? (
                            <MyPrograms
                                onUnstake={openUnstakeDialog}
                                onBrowse={() =>
                                    router.replace(
                                        `/earn?tab=${stakingReady ? 'token-staking' : 'lp-farming'}`,
                                        { scroll: false }
                                    )
                                }
                            />
                        ) : (
                            <ComingSoon label="My Programs" />
                        )}
                        {farmingReady && <MyFarms />}
                    </TabsContent>
                </Tabs>

                <StakeDialog
                    open={isStakeDialogOpen}
                    incentive={selectedIncentive}
                    onClose={() => setIsStakeDialogOpen(false)}
                    onAddLiquidity={openAddLiquidity}
                    onSuccess={bumpRefresh}
                />
                <UnstakeDialog
                    open={isUnstakeDialogOpen}
                    stakedPosition={selectedStakedPosition}
                    onClose={() => setIsUnstakeDialogOpen(false)}
                    onSuccess={bumpRefresh}
                />
                <FarmUnstakeDialog
                    open={isFarmUnstakeOpen}
                    incentive={unstakeFarm}
                    onClose={() => setIsFarmUnstakeOpen(false)}
                    onSuccess={bumpRefresh}
                />
                <CreateFarmDialog
                    open={isCreateFarmOpen}
                    program={createProgram}
                    onClose={() => setIsCreateFarmOpen(false)}
                    onSuccess={bumpRefresh}
                />
                <AddLiquidityDialog
                    open={isAddLiquidityOpen}
                    initialPool={addLiquidityPool}
                    onClose={() => setIsAddLiquidityOpen(false)}
                    onSuccess={bumpRefresh}
                />
                <CreateEarnProgramDialog
                    open={isProgramPickerOpen}
                    onClose={() => setIsProgramPickerOpen(false)}
                    onSelect={pickProgram}
                />
                <CreateStakingPoolDialog
                    open={isCreateStakingPoolOpen}
                    onClose={() => setIsCreateStakingPoolOpen(false)}
                    onSuccess={bumpRefresh}
                />
            </div>
        </div>
    )
}

function EarnSkeleton() {
    return (
        <div className="flex min-h-screen items-start justify-center p-4 pt-8">
            <div className="w-full max-w-5xl space-y-4">
                <div className="flex gap-4 border-b border-border/50 pb-4">
                    <Bone className="h-5 w-20" />
                    <Bone className="h-5 w-24" />
                    <Bone className="h-5 w-28" />
                </div>
                <ProgramGroupSkeleton />
            </div>
        </div>
    )
}

export default function EarnPage() {
    // Which tabs exist depends on the chain, so nothing is drawn for a chain the wallet is not on.
    if (!useWalletReady()) return <EarnSkeleton />
    return (
        <Suspense fallback={<EarnSkeleton />}>
            <EarnContent />
        </Suspense>
    )
}
