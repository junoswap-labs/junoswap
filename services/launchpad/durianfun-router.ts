import { encodeFunctionData, parseAbi, zeroAddress, type Address, type Hex } from 'viem'
import { durianfunMarketAbi } from './durianfun'
import { bitkub } from '@/lib/wagmi'

// Kill switch: set to 'off' and redeploy to send Durianfun trades straight to its markets again,
// without Junoswap's fee.
const ROUTER_ENABLED = process.env.NEXT_PUBLIC_DURIANFUN_ROUTER !== 'off'

interface DurianfunRouter {
    address: Address
    /** Makes the router's outgoing calls. A sell has to pay its KUB here for the fee to be cut. */
    executor: Address
}

/** Junoswap's fee router for Durianfun curves (junoswap-contracts, DurianfunFrontendWrapper). */
const DURIANFUN_ROUTERS: Record<number, DurianfunRouter> = {
    [bitkub.id]: {
        address: '0x5F610C2fF258e7Ec5c2c4Ab7Ee8201ef76883d3C',
        executor: '0x87570515bAa5C6a03B5F4ED9d742C840c69BD2AE',
    },
}

export function getDurianfunRouter(chainId: number): DurianfunRouter | undefined {
    return ROUTER_ENABLED ? DURIANFUN_ROUTERS[chainId] : undefined
}

export const durianfunRouterAbi = parseAbi([
    'struct ExecuteParams { address target; bytes data; address tokenIn; uint256 amountIn; address tokenOut; uint256 minAmountOut; address recipient; uint256 deadline; }',
    'function execute(ExecuteParams p) payable returns (uint256 amountOut)',
    'function feeBps() view returns (uint32)',
    'function referrer() view returns (address)',
    'error InsufficientOutput(uint256 amountOut, uint256 minAmountOut)',
    'error Expired()',
    'error NotAContract()',
    'error InvalidExecuteParams()',
])

const ROUTER_FEE_DENOMINATOR = 100_000n

/** Same rounding as the contract's previewFee: the calldata must carry the exact net amount. */
export function afterRouterFee(amount: bigint, feeBps: number): bigint {
    return amount - (amount * BigInt(feeBps)) / ROUTER_FEE_DENOMINATOR
}

interface RouterTradeInput {
    side: 'buy' | 'sell'
    router: DurianfunRouter
    market: Address
    token: Address
    /** What the user puts in: KUB before our fee on a buy, tokens on a sell. */
    amount: bigint
    /** What the user must receive, after every fee. */
    minOut: bigint
    user: Address
    referrer: Address
    deadline: bigint
}

export function buildRouterTrade({
    side,
    router,
    market,
    token,
    amount,
    minOut,
    user,
    referrer,
    deadline,
}: RouterTradeInput) {
    const isBuy = side === 'buy'
    const data: Hex = isBuy
        ? encodeFunctionData({
              abi: durianfunMarketAbi,
              functionName: 'swapExactKubForTokens',
              args: [minOut, user, referrer, deadline],
          })
        : encodeFunctionData({
              abi: durianfunMarketAbi,
              functionName: 'swapExactTokensForKub',
              args: [amount, minOut, router.executor, referrer, deadline],
          })
    return {
        params: {
            target: market,
            data,
            tokenIn: isBuy ? zeroAddress : token,
            amountIn: amount,
            tokenOut: isBuy ? token : zeroAddress,
            minAmountOut: minOut,
            recipient: user,
            deadline,
        },
        value: isBuy ? amount : 0n,
    }
}
