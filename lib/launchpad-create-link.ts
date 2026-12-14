import { hasBondingCurve } from '@/lib/deployments'
import { PINATA_GATEWAY } from '@/lib/logo'
import type { CreateTokenForm } from '@/types/launchpad'

/**
 * A link that opens the Create Token dialog already filled in, so tools (the token-launch
 * skill, Juno AI) can hand a user over to junoswap.trade to sign with their own wallet:
 *
 *   /launchpad?create=1&chain=25925&name=Golden%20Carrot&symbol=GCARROT&logo=https://cmswap.mypinata.cloud/ipfs/<cid>
 *     &description=...&website=https://...&twitter=https://x.com/...&telegram=https://t.me/...&buy=10
 *
 * Anyone can craft such a link, so a value that fails its check is dropped rather than shown,
 * and the user still reviews every field and signs in their wallet.
 */
export interface CreateLinkPrefill {
    form: Partial<CreateTokenForm>
    /** The chain the link was made for, or null to use the wallet's chain. */
    chainId: number | null
}

const isLink = (v: string) => /^https?:\/\/\S+$/.test(v) && v.length <= 200

export function parseCreateLink(params: URLSearchParams): CreateLinkPrefill | null {
    if (params.get('create') !== '1') return null

    const get = (key: string) => params.get(key)?.trim() ?? ''
    const form: Partial<CreateTokenForm> = {}

    const name = get('name')
    if (name && name.length <= 64) form.name = name

    const symbol = get('symbol').toUpperCase()
    if (/^[A-Z0-9]{1,10}$/.test(symbol)) form.symbol = symbol

    const description = get('description')
    if (description && description.length <= 1000) form.description = description

    // Same order as the dialog's link fields: website, Twitter / X, Telegram.
    const website = get('website')
    const twitter = get('twitter')
    const telegram = get('telegram')
    if (isLink(website)) form.link1 = website
    if (isLink(twitter)) form.link2 = twitter
    if (isLink(telegram)) form.link3 = telegram

    // Only logos already on Junoswap's Pinata: its gateway is the only one the site shows.
    const logo = get('logo')
    if (
        logo.startsWith(`${PINATA_GATEWAY}/`) &&
        /^[A-Za-z0-9]+$/.test(logo.slice(PINATA_GATEWAY.length + 1))
    )
        form.logo = logo

    const buy = get('buy')
    if (/^\d+(\.\d{1,18})?$/.test(buy) && Number(buy) > 0) form.upfrontBuyAmount = buy

    const chain = Number(get('chain'))
    return { form, chainId: Number.isInteger(chain) && hasBondingCurve(chain) ? chain : null }
}
