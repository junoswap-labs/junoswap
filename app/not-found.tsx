import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'

export default function NotFound() {
    return (
        <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-4 text-center">
            <p className="bg-gradient-to-r from-primary to-[#FF914D] bg-clip-text text-6xl font-bold text-transparent">
                404
            </p>
            <p className="text-muted-foreground">This page could not be found.</p>
            <Link href="/swap" className={buttonVariants()}>
                Back to Swap
            </Link>
        </div>
    )
}
