'use client'

import Link from 'next/link'
import { ArrowLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { TokenIcon } from '@/components/ui/token-icon'
import { cn } from '@/lib/utils'
import type { Token } from '@/types/token'

export interface ProgramGroupSummary {
    icon: React.ReactNode
    verb: 'Stake' | 'Farm'
    title: string
    count: number
    /** How many of them are not running, e.g. "2 ended". */
    note?: string
    /** What the viewer already has in this asset, e.g. "120 KKUB staked". */
    mine?: string
    rewards: readonly Token[]
    /** Undefined while it loads. */
    apr: string | undefined
}

function SummaryContent({
    icon,
    verb,
    title,
    count,
    note,
    mine,
    rewards,
    apr,
}: ProgramGroupSummary) {
    return (
        <>
            {icon}
            <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-semibold tracking-tight">
                    <span className="font-normal text-muted-foreground">{verb}</span> {title}
                </span>
                <span className="block truncate text-sm font-normal text-muted-foreground">
                    {count} program{count === 1 ? '' : 's'}
                    {note && ` (${note})`}
                    {mine && <span className="text-positive">, {mine}</span>}
                </span>
            </span>
            <span className="order-last flex w-full items-center justify-between gap-6 sm:order-none sm:w-auto sm:justify-end">
                <span className="flex items-center gap-2 text-sm font-normal text-muted-foreground">
                    Earn
                    <span className="flex -space-x-1.5">
                        {rewards.slice(0, 4).map((token) => (
                            <span
                                key={token.address}
                                title={token.symbol}
                                className="rounded-full ring-2 ring-card"
                            >
                                <TokenIcon src={token.logo} symbol={token.symbol} size="xs" />
                            </span>
                        ))}
                    </span>
                    {rewards.length > 4 && `+${rewards.length - 4}`}
                </span>
                <span className="flex items-baseline justify-end gap-2 sm:min-w-44">
                    <span className="text-sm font-normal text-muted-foreground">APR</span>
                    {apr === undefined ? (
                        <Bone className="h-6 w-20 self-center" />
                    ) : (
                        <span
                            className={cn(
                                'whitespace-nowrap text-lg font-bold tabular-nums tracking-tight',
                                apr === '—' ? 'text-muted-foreground' : 'text-positive'
                            )}
                        >
                            {apr}
                        </span>
                    )}
                </span>
            </span>
        </>
    )
}

const PROGRAM_ROW =
    'grid gap-4 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.7fr)_14.5rem] lg:items-center'

const SUMMARY_ROW = 'flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:flex-nowrap sm:px-5'

/** One asset in the list: what it can earn, and the way in to its programs. */
export function ProgramGroupLink({ href, ...summary }: ProgramGroupSummary & { href: string }) {
    return (
        <Link
            href={href}
            className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
            <Card
                className={cn(
                    SUMMARY_ROW,
                    'transition-colors group-hover:border-primary/30 group-hover:bg-muted/30'
                )}
            >
                <SummaryContent {...summary} />
                <ChevronRight
                    aria-hidden
                    className="h-5 w-5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                />
            </Card>
        </Link>
    )
}

/** The full page of one asset: its summary, then every program it can go into. */
export function ProgramGroupPage({
    summary,
    action,
    filters,
    emptyText,
    isLoadingMore = false,
    children,
}: {
    summary: ProgramGroupSummary
    /** Sits beside the heading. */
    action: React.ReactNode
    /** A row of its own under the heading. */
    filters?: React.ReactNode
    emptyText: string
    /** More programs may still arrive, so nothing is called empty yet. */
    isLoadingMore?: boolean
    children: React.ReactNode
}) {
    return (
        <>
            <Card className={SUMMARY_ROW}>
                <SummaryContent {...summary} />
            </Card>
            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-lg font-semibold sm:text-xl">Choose a program</h2>
                {action}
            </div>
            {filters}
            {summary.count === 0 && !isLoadingMore ? (
                <EmptyState title="No programs here" description={emptyText} />
            ) : (
                <Card className="divide-y divide-border overflow-hidden">
                    {children}
                    {isLoadingMore && <ProgramRowsSkeleton count={1} />}
                </Card>
            )}
        </>
    )
}

export function ProgramBackLink({ href, label }: { href: string; label: string }) {
    return (
        <Link
            href={href}
            className="relative after:absolute after:inset-x-0 inline-flex items-center gap-1.5 text-sm text-muted-foreground after:-inset-y-3 hover:text-foreground"
        >
            <ArrowLeft className="h-4 w-4" />
            {label}
        </Link>
    )
}

/** The grey shape of something still loading. */
export function Bone({ className }: { className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                'block animate-pulse rounded bg-muted motion-reduce:animate-none',
                className
            )}
        />
    )
}

function Loading({ className, children }: { className?: string; children: React.ReactNode }) {
    return (
        <div role="status" className={className}>
            {children}
            <span className="sr-only">Loading</span>
        </div>
    )
}

function SummaryBones() {
    return (
        <>
            <Bone className="h-9 w-9 shrink-0 rounded-full" />
            <span className="min-w-0 flex-1 space-y-2">
                <Bone className="h-5 w-32" />
                <Bone className="h-4 w-20" />
            </span>
            <span className="order-last flex w-full items-center justify-between gap-6 sm:order-none sm:w-auto sm:justify-end">
                <Bone className="h-5 w-16" />
                <span className="flex justify-end sm:min-w-44">
                    <Bone className="h-6 w-28" />
                </span>
            </span>
        </>
    )
}

/** Stands in for the list of tokens or pairs. */
export function ProgramGroupSkeleton({ count = 3 }: { count?: number }) {
    return (
        <Loading className="space-y-3">
            {Array.from({ length: count }, (_, i) => (
                <Card key={i} className={SUMMARY_ROW}>
                    <SummaryBones />
                    <Bone className="h-5 w-5 shrink-0" />
                </Card>
            ))}
        </Loading>
    )
}

/** Stands in for program rows; sits inside the same card the rows do. */
export function ProgramRowsSkeleton({ count = 3 }: { count?: number }) {
    return (
        <Loading className="divide-y divide-border">
            {Array.from({ length: count }, (_, i) => (
                <div key={i} className={PROGRAM_ROW}>
                    <div className="flex items-center gap-3">
                        <Bone className="h-9 w-9 shrink-0 rounded-full" />
                        <div className="space-y-2">
                            <Bone className="h-4 w-28" />
                            <Bone className="h-3 w-36" />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                        {[0, 1, 2, 3].map((n) => (
                            <div key={n} className="space-y-2">
                                <Bone className="h-3 w-12" />
                                <Bone className="h-4 w-16" />
                            </div>
                        ))}
                    </div>
                    <div className="flex gap-2 lg:justify-end">
                        <Bone className="h-8 flex-1 rounded-xl lg:w-16 lg:flex-none" />
                        <Bone className="h-8 flex-1 rounded-xl lg:w-20 lg:flex-none" />
                    </div>
                </div>
            ))}
        </Loading>
    )
}

/** Stands in for the page of one token or pair. */
export function ProgramGroupPageSkeleton() {
    return (
        <>
            <Card className={SUMMARY_ROW}>
                <SummaryBones />
            </Card>
            <Bone className="h-9 w-44" />
            <Card className="overflow-hidden">
                <ProgramRowsSkeleton />
            </Card>
        </>
    )
}

/** Stands in for the full page of one program. */
export function ProgramDetailSkeleton() {
    return (
        <Loading className="space-y-6">
            <div className="flex items-center gap-4 rounded-3xl border border-border/50 bg-card/60 p-6 sm:p-8">
                <Bone className="h-16 w-16 shrink-0 rounded-full" />
                <div className="space-y-3">
                    <Bone className="h-8 w-48" />
                    <Bone className="h-4 w-36" />
                </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                    <div
                        key={i}
                        className="space-y-3 rounded-2xl border border-border/50 bg-card/60 p-4"
                    >
                        <Bone className="h-3 w-16" />
                        <Bone className="h-7 w-24" />
                    </div>
                ))}
            </div>
            <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
                <div className="space-y-6">
                    {[0, 1].map((i) => (
                        <Card key={i} className="space-y-4 p-5">
                            <Bone className="h-5 w-32" />
                            <Bone className="h-2 w-full rounded-full" />
                            <Bone className="h-4 w-2/3" />
                        </Card>
                    ))}
                </div>
                <Card className="h-fit space-y-4 p-5">
                    <Bone className="h-5 w-28" />
                    <Bone className="h-12 w-full" />
                    <Bone className="h-9 w-full rounded-xl" />
                </Card>
            </div>
        </Loading>
    )
}

/** Row action that opens the full page of a program. */
export function DetailsLink({ href }: { href: string }) {
    return (
        <Link href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <Maximize2 />
            Details
        </Link>
    )
}

export interface ProgramMetric {
    label: string
    value: React.ReactNode
    sub?: React.ReactNode
    hint?: string
    accent?: boolean
    isLoading?: boolean
}

/** One program: who it is, its numbers, and what can be done with it. Used by every earn list. */
export function ProgramRow({
    identity,
    metrics,
    actions,
}: {
    identity: React.ReactNode
    metrics: readonly ProgramMetric[]
    actions: React.ReactNode
}) {
    return (
        <div className={PROGRAM_ROW}>
            <div className="min-w-0">{identity}</div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                {metrics.map((metric) => (
                    <div key={metric.label} className="min-w-0" title={metric.hint}>
                        <dt className="truncate text-xs text-muted-foreground">{metric.label}</dt>
                        <dd
                            className={cn(
                                'mt-0.5 truncate text-sm font-semibold tabular-nums',
                                metric.accent && 'text-positive'
                            )}
                        >
                            {metric.isLoading ? <Bone className="mt-1 h-4 w-14" /> : metric.value}
                        </dd>
                        {metric.sub && !metric.isLoading && (
                            <dd className="truncate text-xs tabular-nums text-muted-foreground">
                                {metric.sub}
                            </dd>
                        )}
                    </div>
                ))}
            </dl>
            <div className="flex gap-2 lg:justify-end [&>*]:flex-1 lg:[&>*]:flex-none">
                {actions}
            </div>
        </div>
    )
}
