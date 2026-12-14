import { describe, it, expect } from 'vitest'
import { parseCreateLink } from '../launchpad-create-link'

const LOGO = 'https://cmswap.mypinata.cloud/ipfs/bafkreiabc123'
const parse = (q: string) => parseCreateLink(new URLSearchParams(q))

describe('parseCreateLink', () => {
    it('ignores links without create=1', () => {
        expect(parse('name=x')).toBeNull()
        expect(parse('create=true&name=x')).toBeNull()
    })

    it('fills every valid field', () => {
        const q = new URLSearchParams({
            create: '1',
            chain: '25925',
            name: ' Golden Carrot ',
            symbol: 'gcarrot',
            logo: LOGO,
            description: 'From the farm',
            website: 'https://game.example',
            twitter: 'https://x.com/game',
            telegram: 'https://t.me/game',
            buy: '2.5',
        })
        expect(parseCreateLink(q)).toEqual({
            chainId: 25925,
            form: {
                name: 'Golden Carrot',
                symbol: 'GCARROT',
                logo: LOGO,
                description: 'From the farm',
                link1: 'https://game.example',
                link2: 'https://x.com/game',
                link3: 'https://t.me/game',
                upfrontBuyAmount: '2.5',
            },
        })
    })

    it('drops values that fail their check instead of showing them', () => {
        const { form, chainId } = parse(
            'create=1&chain=56&symbol=TOO%20LONG%20SYM&logo=https://evil.example/x.png&website=javascript:alert(1)&buy=-1&name=' +
                'a'.repeat(65)
        )!
        expect(form).toEqual({})
        expect(chainId).toBeNull()
    })

    it('rejects a logo path that tries to leave the gateway', () => {
        expect(parse(`create=1&logo=${LOGO}/../../x`)!.form.logo).toBeUndefined()
        expect(parse('create=1&buy=0')!.form.upfrontBuyAmount).toBeUndefined()
    })
})
