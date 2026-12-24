'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { zeroAddress } from 'viem'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useCreateToken } from '@/hooks/useCreateToken'
import { useLaunchpadChainId } from '@/hooks/useLaunchpadChainId'
import { useWalletChainId } from '@/hooks/useWalletChainId'
import { toastError, toastSuccess, toastWarning } from '@/lib/toast'
import { TxFlowDialog, actionStep } from '@/components/ui/tx-flow-dialog'
import { TxStageRecord } from '@/components/ui/tx-stage'
import { uploadToPinata } from '@/app/actions/upload-to-pinata'
import { getChainMetadata } from '@/lib/wagmi'
import { formatKub, formatTokenAmount } from '@/services/launchpad/launchpad'
import type { CreateLinkPrefill } from '@/lib/launchpad-create-link'
import type { CreateTokenForm, LaunchToken } from '@/types/launchpad'
import { Globe, Twitter, MessageCircle, Coins, Info } from 'lucide-react'
import { LogoUpload } from './logo-upload'

interface CreateTokenDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Values from a create link (see lib/launchpad-create-link). */
    prefill?: CreateLinkPrefill
}

const EMPTY_FORM: CreateTokenForm = {
    name: '',
    symbol: '',
    logo: '',
    description: '',
    link1: '',
    link2: '',
    link3: '',
    upfrontBuyAmount: '',
}

export function CreateTokenDialog({ open, onOpenChange, prefill }: CreateTokenDialogProps) {
    const { isConnected, address } = useAccount()
    const { switchChain, isPending: isSwitchingChain } = useSwitchChain()
    const queryClient = useQueryClient()
    const router = useRouter()
    const chainId = useLaunchpadChainId()
    const walletChainId = useWalletChainId()

    const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null)
    const [uploadingLogo, setUploadingLogo] = useState(false)
    const [txOpen, setTxOpen] = useState(false)

    const [form, setForm] = useState<CreateTokenForm>({ ...EMPTY_FORM, ...prefill?.form })
    // A link made for testnet must not create on mainnet (or the reverse) just because the
    // wallet happens to be there.
    const wrongChain = isConnected && !!prefill?.chainId && prefill.chainId !== walletChainId

    const {
        create,
        phase,
        isExecuting,
        isConfirming,
        isSuccess,
        isError,
        error,
        hash,
        createdTokenAddress,
        expectedTokens,
        totalCost,
    } = useCreateToken({
        form: form.name && form.symbol ? form : null,
    })

    useEffect(() => {
        if (open) {
            setForm({ ...EMPTY_FORM, ...prefill?.form })
            setPendingLogoFile(null)
        }
    }, [open, prefill])

    const handleSuccess = useCallback(async () => {
        const metadata = getChainMetadata(chainId)
        toastSuccess('Token created!', {
            action: {
                label: 'View Transaction',
                onClick: () => window.open(`${metadata.explorer}/tx/${hash}`, '_blank'),
            },
        })
        // The tx dialog owns the success frame; it redirects to the token page from there.
    }, [chainId, hash])

    useEffect(() => {
        if (isSuccess) handleSuccess()
    }, [isSuccess, handleSuccess])

    // Navigating on isSuccess used to unmount the dialog the instant the receipt landed,
    // so the confirmed frame never got to render. The redirect now waits for Done.
    const goToToken = useCallback(() => {
        onOpenChange(false)
        if (createdTokenAddress) {
            router.push(`/launchpad/token/${createdTokenAddress}?chain=${chainId}`)
        }
    }, [createdTokenAddress, router, chainId, onOpenChange])

    useEffect(() => {
        if (isError && error && phase === 'error') {
            toastWarning(
                'Token created, but upfront buy failed. You can buy manually on the token page.'
            )
            onOpenChange(false)
        }
    }, [isError, error, phase, onOpenChange])

    useEffect(() => {
        if (isError && error && phase === 'error' && !hash) {
            toastError(error, 'Token creation failed')
        }
    }, [isError, error, phase, hash])

    type TokenListCache = { tokens: LaunchToken[]; snapshotMap: Map<string, unknown> }
    const didPrependRef = useRef(false)

    useEffect(() => {
        if (!createdTokenAddress) {
            didPrependRef.current = false
            return
        }
        if (didPrependRef.current) return
        didPrependRef.current = true

        queryClient.setQueryData<TokenListCache>(['launchpad-token-list'], (old) => {
            if (!old) return old
            const lower = createdTokenAddress.toLowerCase()
            if (old.tokens.some((t) => t.address.toLowerCase() === lower)) return old
            const optimistic: LaunchToken = {
                address: createdTokenAddress,
                name: form.name,
                symbol: form.symbol,
                logo: form.logo,
                description: form.description,
                link1: form.link1,
                link2: form.link2,
                link3: form.link3,
                link4: '',
                creator: address ?? zeroAddress,
                createdTime: Math.floor(Date.now() / 1000),
                chainId,
                graduatedAt: null,
                isGraduated: false,
            }
            return { ...old, tokens: [optimistic, ...old.tokens] }
        })

        queryClient.invalidateQueries({ queryKey: ['launchpad-token-list'] })
        const timeout = setTimeout(() => {
            queryClient.invalidateQueries({ queryKey: ['launchpad-token-list'] })
        }, 4000)
        return () => clearTimeout(timeout)
    }, [createdTokenAddress, form, address, queryClient, chainId])

    const updateField = (field: keyof CreateTokenForm, value: string) => {
        setForm((prev) => ({ ...prev, [field]: value }))
    }

    const handleCreate = async () => {
        let logoUrl = form.logo

        if (pendingLogoFile) {
            setUploadingLogo(true)
            const fd = new FormData()
            fd.append('file', pendingLogoFile)
            const result = await uploadToPinata(fd)
            setUploadingLogo(false)

            if (!result.success) {
                toastError(new Error(result.error), 'Logo upload failed')
                return
            }

            logoUrl = result.url
            setForm((prev) => ({ ...prev, logo: result.url }))
            setPendingLogoFile(null)
        }

        setTxOpen(true)
        create(logoUrl)
    }

    const getButtonText = () => {
        if (!isConnected) return 'Connect Wallet'
        if (!form.name.trim() || !form.symbol.trim()) return 'Enter Name & Symbol'
        if (uploadingLogo) return 'Uploading logo...'
        if (phase === 'creating') return 'Creating token...'
        if (phase === 'buying') return 'Buying tokens...'
        return 'Create Token'
    }

    const isButtonDisabled =
        !isConnected ||
        wrongChain ||
        !form.name.trim() ||
        !form.symbol.trim() ||
        uploadingLogo ||
        isExecuting ||
        isConfirming

    const hasUpfrontBuy = form.upfrontBuyAmount && parseFloat(form.upfrontBuyAmount) > 0

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-semibold">Create Token</DialogTitle>
                    </DialogHeader>

                    <div className="space-y-3.5">
                        {prefill && (
                            <div className="flex gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
                                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                                <p>
                                    Filled in from a link. Check every field before creating: the
                                    name, symbol and logo can&apos;t be changed later.
                                </p>
                            </div>
                        )}
                        {wrongChain && prefill?.chainId && (
                            <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs">
                                <span>
                                    This link is for {getChainMetadata(prefill.chainId).name}, but
                                    your wallet is on another network.
                                </span>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => switchChain({ chainId: prefill.chainId! })}
                                    disabled={isSwitchingChain}
                                >
                                    Switch
                                </Button>
                            </div>
                        )}
                        <div className="flex gap-3">
                            <LogoUpload
                                onFileSelect={(file) => {
                                    setPendingLogoFile(file)
                                    if (!file) updateField('logo', '')
                                }}
                                initialUrl={form.logo || undefined}
                                compact
                            />
                            <div className="flex-1 space-y-2">
                                <Input
                                    placeholder="Token Name *"
                                    value={form.name}
                                    onChange={(e) => updateField('name', e.target.value)}
                                />
                                <Input
                                    placeholder="SYMBOL *"
                                    value={form.symbol}
                                    onChange={(e) =>
                                        updateField('symbol', e.target.value.toUpperCase())
                                    }
                                    maxLength={10}
                                    className="uppercase"
                                />
                            </div>
                        </div>

                        <Textarea
                            placeholder="Description (optional)"
                            value={form.description}
                            onChange={(e) => updateField('description', e.target.value)}
                        />

                        <div className="space-y-1.5">
                            <div className="relative">
                                <Globe className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    placeholder="Website"
                                    value={form.link1}
                                    onChange={(e) => updateField('link1', e.target.value)}
                                    className="pl-9 h-8 text-sm"
                                />
                            </div>
                            <div className="relative">
                                <Twitter className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    placeholder="Twitter / X"
                                    value={form.link2}
                                    onChange={(e) => updateField('link2', e.target.value)}
                                    className="pl-9 h-8 text-sm"
                                />
                            </div>
                            <div className="relative">
                                <MessageCircle className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    placeholder="Telegram"
                                    value={form.link3}
                                    onChange={(e) => updateField('link3', e.target.value)}
                                    className="pl-9 h-8 text-sm"
                                />
                            </div>
                        </div>

                        <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                <Coins className="h-3.5 w-3.5" />
                                Buy Upfront (Optional)
                            </div>
                            <div className="relative">
                                <Input
                                    type="number"
                                    placeholder="0.0"
                                    min="0"
                                    step="0.01"
                                    value={form.upfrontBuyAmount}
                                    onChange={(e) =>
                                        updateField('upfrontBuyAmount', e.target.value)
                                    }
                                    className="pr-12"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                                    KUB
                                </span>
                            </div>
                            {expectedTokens > 0n && (
                                <p className="text-xs text-muted-foreground">
                                    ~{formatTokenAmount(expectedTokens)} tokens
                                </p>
                            )}
                        </div>

                        <div className="flex items-center justify-between text-sm px-1">
                            <span className="text-muted-foreground">
                                Total{hasUpfrontBuy ? ' (fee + buy)' : ''}
                            </span>
                            <span className="font-semibold">{formatKub(totalCost)} KUB</span>
                        </div>

                        <Button
                            className="w-full"
                            size="lg"
                            onClick={handleCreate}
                            disabled={isButtonDisabled}
                            isLoading={isExecuting || isConfirming}
                            loadingText={getButtonText()}
                        >
                            {getButtonText()}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Its own Radix root, outside the other one, so the two modals don't fight over focus. */}
            <TxFlowDialog
                open={txOpen}
                onOpenChange={setTxOpen}
                title="Launch token"
                steps={[
                    actionStep({
                        label: `Launch ${form.symbol || 'token'}`,
                        flags: {
                            isPending: isExecuting,
                            isConfirming,
                            isSuccess,
                            isError,
                            error,
                            hash,
                        },
                        run: () => create(form.logo),
                        renderStage: (stagePhase) => (
                            <TxStageRecord
                                phase={stagePhase}
                                chainId={chainId}
                                hash={hash}
                                rows={[
                                    ['Name', form.name || '—'],
                                    ['Symbol', form.symbol || '—'],
                                    ['Curve', 'Bonding'],
                                    [
                                        'Upfront buy',
                                        hasUpfrontBuy ? `${form.upfrontBuyAmount} KUB` : 'None',
                                    ],
                                ]}
                            />
                        ),
                    }),
                ]}
                chainId={chainId}
                onDone={goToToken}
            />
        </>
    )
}
