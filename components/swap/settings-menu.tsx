'use client'

import { useState, useEffect } from 'react'
import { Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { cn, isValidNumberInput } from '@/lib/utils'

const SLIPPAGE_PRESETS = [0.1, 0.5, 1] as const

interface SettingsMenuProps {
    slippage: number
    deadlineMinutes?: number
    onSlippageChange: (slippage: number) => void
    onDeadlineChange?: (minutes: number) => void
    /** When given, the trigger shows the slippage whenever it differs from this. */
    defaultSlippage?: number
    keepAmountAfterSwap?: boolean
    onKeepAmountAfterSwapChange?: (enabled: boolean) => void
    anyStablecoin?: boolean
    onAnyStablecoinChange?: (enabled: boolean) => void
}

function isValidSlippage(value: string): boolean {
    const num = parseFloat(value)
    if (isNaN(num) || num < 0.01 || num > 50) return false
    return (value.split('.')[1]?.length ?? 0) <= 2
}

function isValidDeadline(value: string): boolean {
    return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 60
}

export function SettingsMenu({
    slippage,
    deadlineMinutes,
    onSlippageChange,
    onDeadlineChange,
    defaultSlippage,
    keepAmountAfterSwap,
    onKeepAmountAfterSwapChange,
    anyStablecoin,
    onAnyStablecoinChange,
}: SettingsMenuProps) {
    const showSlippageChip = defaultSlippage !== undefined && slippage !== defaultSlippage
    const showDeadline = deadlineMinutes != null && onDeadlineChange != null
    const showKeepAmount = keepAmountAfterSwap != null && onKeepAmountAfterSwapChange != null
    const [open, setOpen] = useState(false)
    const isPreset = SLIPPAGE_PRESETS.some((p) => p === slippage)
    const [slippageInput, setSlippageInput] = useState(isPreset ? '' : String(slippage))
    const [deadlineInput, setDeadlineInput] = useState(String(deadlineMinutes ?? ''))

    useEffect(() => {
        if (open) {
            setSlippageInput(isPreset ? '' : String(slippage))
            setDeadlineInput(String(deadlineMinutes ?? ''))
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    const handleSlippageInput = (value: string) => {
        if (value !== '' && !isValidNumberInput(value)) return
        setSlippageInput(value)
        if (isValidSlippage(value)) onSlippageChange(parseFloat(value))
    }

    const handleDeadlineInput = (value: string) => {
        if (!/^\d*$/.test(value)) return
        setDeadlineInput(value)
        if (isValidDeadline(value)) onDeadlineChange?.(Number(value))
    }

    const slippageInputInvalid = slippageInput !== '' && !isValidSlippage(slippageInput)
    const deadlineInputInvalid = deadlineInput !== '' && !isValidDeadline(deadlineInput)

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size={showSlippageChip ? 'sm' : 'icon'}
                    aria-label="Swap settings"
                    title="Swap settings"
                    data-guide="swap-settings"
                    className={cn(
                        showSlippageChip ? 'h-8 gap-1 px-2 text-xs' : 'h-8 w-8',
                        open
                            ? 'bg-accent text-accent-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                    )}
                >
                    {showSlippageChip && <span>{slippage}% slippage</span>}
                    <Settings className="h-4 w-4" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="end"
                className="w-64 p-3 space-y-3"
                data-guide="swap-settings-panel"
            >
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">Max slippage</span>
                        <span className="text-xs font-medium">{slippage}%</span>
                    </div>
                    <div className="flex gap-1">
                        {SLIPPAGE_PRESETS.map((preset) => (
                            <button
                                key={preset}
                                type="button"
                                className={cn(
                                    'relative after:absolute after:inset-x-0 h-7 flex-1 rounded-md text-xs transition-colors after:-inset-y-2',
                                    slippage === preset && slippageInput === ''
                                        ? 'bg-accent font-medium text-accent-foreground'
                                        : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                                )}
                                onClick={() => {
                                    setSlippageInput('')
                                    onSlippageChange(preset)
                                }}
                            >
                                {preset}%
                            </button>
                        ))}
                        <div className="relative flex-[1.5]">
                            <Input
                                type="text"
                                inputMode="decimal"
                                placeholder="Custom"
                                value={slippageInput}
                                onChange={(e) => handleSlippageInput(e.target.value)}
                                onBlur={() => {
                                    if (slippageInputInvalid)
                                        setSlippageInput(isPreset ? '' : String(slippage))
                                }}
                                className={cn(
                                    'h-7 w-full rounded-md bg-muted/50 px-2 pr-5 text-right text-xs placeholder:text-xs',
                                    slippageInput !== '' &&
                                        !slippageInputInvalid &&
                                        'bg-accent font-medium',
                                    slippageInputInvalid &&
                                        'text-destructive ring-1 ring-inset ring-destructive'
                                )}
                            />
                            <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                %
                            </span>
                        </div>
                    </div>
                    {slippage > 5 && (
                        <p className="text-[11px] leading-4 text-amber-600 dark:text-amber-400">
                            High slippage: bots can front-run this trade and you may get much less
                            than quoted.
                        </p>
                    )}
                    {slippage < 0.1 && (
                        <p className="text-[11px] leading-4 text-muted-foreground">
                            Very low slippage: the swap may fail if the price moves.
                        </p>
                    )}
                </div>
                {showDeadline && (
                    <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">Tx deadline</span>
                        <div className="flex items-center gap-1.5">
                            <Input
                                type="text"
                                inputMode="numeric"
                                value={deadlineInput}
                                onChange={(e) => handleDeadlineInput(e.target.value)}
                                onBlur={() => {
                                    if (deadlineInput === '' || deadlineInputInvalid)
                                        setDeadlineInput(String(deadlineMinutes))
                                }}
                                className={cn(
                                    'h-7 w-14 rounded-md bg-muted/50 px-2 text-right text-xs',
                                    deadlineInputInvalid &&
                                        'text-destructive ring-1 ring-inset ring-destructive'
                                )}
                            />
                            <span className="text-xs text-muted-foreground">min</span>
                        </div>
                    </div>
                )}
                {showKeepAmount && (
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                        <span className="space-y-0.5">
                            <span className="block text-xs text-muted-foreground">
                                Keep amount after swap
                            </span>
                            <span className="block text-[11px] leading-4 text-muted-foreground/70">
                                For buying the same amount again
                            </span>
                        </span>
                        <Switch
                            checked={keepAmountAfterSwap}
                            onCheckedChange={onKeepAmountAfterSwapChange}
                        />
                    </label>
                )}
                {anyStablecoin != null && onAnyStablecoinChange && (
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                        <span className="space-y-0.5">
                            <span className="block text-xs text-muted-foreground">
                                Any stablecoin
                            </span>
                            <span className="block text-[11px] leading-4 text-muted-foreground/70">
                                List routes that pay out in another stablecoin
                            </span>
                        </span>
                        <Switch checked={anyStablecoin} onCheckedChange={onAnyStablecoinChange} />
                    </label>
                )}
            </PopoverContent>
        </Popover>
    )
}
