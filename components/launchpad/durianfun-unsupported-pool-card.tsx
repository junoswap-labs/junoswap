import type { Address } from 'viem'
import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

export function DurianfunUnsupportedPoolCard({ tokenAddr }: { tokenAddr: Address }) {
    return (
        <Card>
            <CardContent className="space-y-4 p-4 text-center sm:p-6">
                <div>
                    <p className="text-lg font-semibold text-positive">Token Graduated!</p>
                    <p className="mt-2 text-sm text-muted-foreground">
                        This token now trades in Durianfun&apos;s own pool, which Junoswap
                        doesn&apos;t support yet.
                    </p>
                </div>
                <Button asChild variant="outline" className="w-full">
                    <a
                        href={`https://durianfun.xyz/coins/${tokenAddr}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Trade on Durianfun
                        <ExternalLink className="ml-2 h-4 w-4" />
                    </a>
                </Button>
            </CardContent>
        </Card>
    )
}
