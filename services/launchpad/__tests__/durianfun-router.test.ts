import { describe, expect, it } from 'vitest'
import { decodeFunctionData, zeroAddress } from 'viem'
import { durianfunMarketAbi } from '../durianfun'
import { afterRouterFee, buildRouterTrade } from '../durianfun-router'

const router = {
    address: '0x1111111111111111111111111111111111111111',
    executor: '0x2222222222222222222222222222222222222222',
} as const
const MARKET = '0x3333333333333333333333333333333333333333'
const TOKEN = '0x4444444444444444444444444444444444444444'
const USER = '0x5555555555555555555555555555555555555555'
const base = {
    router,
    market: MARKET,
    token: TOKEN,
    amount: 1000n,
    minOut: 900n,
    user: USER,
    referrer: zeroAddress,
    deadline: 123n,
} as const
const decode = (data: `0x${string}`) => decodeFunctionData({ abi: durianfunMarketAbi, data })

describe('afterRouterFee', () => {
    it('takes 0.25% at 250 and floors the fee like the contract', () => {
        expect(afterRouterFee(10n ** 18n, 250)).toBe(997_500_000_000_000_000n)
        expect(afterRouterFee(399n, 250)).toBe(399n)
        expect(afterRouterFee(400n, 250)).toBe(399n)
    })
})

describe('buildRouterTrade', () => {
    it('buys straight to the user so the market records them as the buyer', () => {
        const { params, value } = buildRouterTrade({ ...base, side: 'buy' })
        expect(decode(params.data).args).toEqual([900n, USER, zeroAddress, 123n])
        expect(value).toBe(1000n)
        expect(params).toMatchObject({ tokenIn: zeroAddress, tokenOut: TOKEN, recipient: USER })
    })

    it('sells to the executor, which the router needs to cut its fee, and pays the user', () => {
        const { params, value } = buildRouterTrade({ ...base, side: 'sell' })
        expect(decode(params.data).args).toEqual([1000n, 900n, router.executor, zeroAddress, 123n])
        expect(value).toBe(0n)
        expect(params).toMatchObject({ tokenIn: TOKEN, tokenOut: zeroAddress, recipient: USER })
    })
})
