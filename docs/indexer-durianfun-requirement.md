# Requirement: Durianfun ใน indexer (`junoswap-core`)

KUB Chain mainnet, chain id `96` · ตรวจข้อมูลเมื่อ 2026-12-24

## สรุปงาน

| # | งาน | ทำเมื่อไหร่ |
|---|---|---|
| R1 | อ่านผู้ซื้อขายจริงจาก Junoswap router | **ด่วน** หน้าเว็บเปิดใช้ router โดยไม่รอข้อนี้ ต้อง reindex ย้อนหลังตั้งแต่ block 38159709 |
| R2 | เก็บซื้อขายจาก pool ของ Durianfun เอง | ก่อนเหรียญแรกจะ graduate ไปที่นั่น ตอนนี้ยังไม่ด่วน |
| R3 | เพิ่มเหรียญรุ่นเก่า 27 ตัว | ทำเฉพาะถ้าอยากโชว์บนเว็บเรา |

ใช้ได้อยู่แล้ว ไม่ต้องแก้: เหรียญและการซื้อขายบน curve ของ V4.6.7 กับ V5, การซื้อขายหลัง graduate ไป Kublerx, field `graduationTarget`

ผู้เขียนไม่มีโค้ด `junoswap-core` ข้อที่บอกว่า "ใช้ได้อยู่แล้ว" ดูจากข้อมูลที่ GraphQL ส่งออกมา ส่วน R2 ให้เช็คในโค้ดก่อนว่ามีอยู่แล้วหรือไม่

## Address ทั้งหมด

### Factory

| เวอร์ชัน | Address | Start block | สถานะใน indexer |
|---|---|---|---|
| V5 | `0xE3861e300043d8c20A927340cbA6379D0BECb793` | 34014875 | มีแล้ว |
| V4.6.7 | `0x0480017E51dC813a0fad8aA73EAb2f8476ac0e8F` | 32196516 | มีแล้ว |
| V4.6.6 | `0x89b6b73BD18dbEA0e2218c25c1963fd5FBaB3c87` | 31387996 | **เพิ่ม (R3)** |
| V4.5 | `0xdf4f3dB298A9aDe853191F58b4b2a322D47EC005` | 30999992 | **เพิ่ม (R3)** |

### Pool หลัง graduate

| ใช้กับ | Address | Start block | สถานะ |
|---|---|---|---|
| V5 → Durian V3 factory | `0xC010FbB2377e6C833F7b3eD91edc3794C97D3D0A` | 34014863 | **เพิ่ม (R2)** |
| V4.6.7 → Durian AMM | ไม่มี address กลาง สร้างหนึ่ง contract ต่อเหรียญตอน graduate | - | **เพิ่มแบบ dynamic (R2)** |
| Kublerx V3 factory | `0xD679d310008A2595B8d3DeB83bb93EB23F9b0942` | 31936260 | มีแล้ว |

### Junoswap router

| Chain | ชื่อ | Address | Start block | สถานะ |
|---|---|---|---|---|
| Mainnet (96) | `DurianfunFrontendWrapper` | `0x5F610C2fF258e7Ec5c2c4Ab7Ee8201ef76883d3C` | 38159709 | **เพิ่ม (R1)** |
| Mainnet (96) | `CallExecutor` | `0x87570515bAa5C6a03B5F4ED9d742C840c69BD2AE` | 38159709 | ใช้เทียบ `seller` เท่านั้น ไม่มี event |
| Testnet (25925) | `DurianfunFrontendWrapper` | `0x08974B8B10A59ba1D9fFe9A24e9320160b4F19B1` | 38234129 | ไม่จำเป็น |
| Testnet (25925) | `CallExecutor` | `0x1e5287ea7D4f10d906Cfa58C2FcED56295C5e648` | 38234129 | ไม่จำเป็น |

### ใช้อ้างอิง ไม่ต้อง index

| ชื่อ | Address |
|---|---|
| V5 Durian V3 graduator | `0xE586D5b1078b9C8F839D1B7Ad9Cb2E2E4576eA8A` |
| V5 Durian V3 seeder | `0x451FcfE1C44654067dCd0bf74d85790B31023FA6` |
| V5 Kublerx graduator | `0xB24622CE06A43E2BCdC2A659AD0D78Fef8666c9F` |
| V5 referral registry | `0xA34Af943ae27e364beCf815938aD8b257CaD3d97` |
| V4.6.7 referral registry | `0xC02d480E768f73118a1650Eb2aEb86c40611794B` |
| KKUB | `0x67eBD850304c70d983B2d1b93ea79c7CD6c3F6b5` |

## R1: ผู้ซื้อขายจริงเมื่อเทรดผ่าน router

**ปัญหา:** `swapEvent.sender` มาจาก event ของตลาด ตอนขายผ่าน router ตลาดจ่าย KUB ให้ router ก่อน (เพื่อหัก fee) `TokensSold.seller` จึงเป็น router ถ้าไม่แก้ PnL, leaderboard, points และประวัติเทรดของผู้ขายจะผิด ฝั่งซื้อไม่มีปัญหา เพราะ `TokensBought.buyer` เป็นผู้รับเหรียญ

**ต้องทำ:** ถ้า `TokensSold.seller` คือ router ให้ใช้ผู้ขายจาก event ของ router ใน transaction เดียวกัน

- ขายผ่าน `sell()` ใช้ `Sold.seller` จับคู่ด้วย `Sold.market`
- ขายผ่าน `execute()` ใช้ `Executed.user` จับคู่ด้วย `Executed.target` กรณีนี้ `TokensSold.seller` จะเป็น `CallExecutor` (อ่าน address จาก `router.executor()`) ไม่ใช่ตัว router

```solidity
event Bought(address indexed buyer, address indexed market, address recipient, uint256 kubIn, uint256 feeKub, uint256 tokensOut);
event Sold(address indexed seller, address indexed market, address indexed token, address recipient, uint256 tokenIn, uint256 feeKub, uint256 kubOut);
event Executed(address indexed user, address indexed target, address indexed recipient, bytes4 selector, address tokenIn, uint256 amountIn, uint256 fee, address tokenOut, uint256 amountOut);
```

- **ลำดับ log:** event ของ router ออก**หลัง** event ของตลาด ตอนประมวลผล `TokensSold` จึงยังไม่เห็น `Sold` ต้องกลับไปแก้แถวเดิมตอนเจอ `Sold` รวมถึงยอดสะสมต่อผู้ใช้ที่คิดไปแล้ว
- **ยอดเงิน:** `TokensSold.kubOut` ยังไม่หัก fee ของเรา ส่วน `Sold.kubOut` คือที่ผู้ใช้ได้จริง ให้คิดราคาและกราฟจากตลาด แต่คิด PnL จาก router
- **`viaFrontend`:** ให้เป็นจริงเมื่อเทรดผ่าน router

**ผ่านเมื่อ:** ขายผ่าน router แล้ว `swapEvent.sender` เป็นกระเป๋าผู้ใช้ และไม่มีแถวไหนที่ `sender` เป็น router หรือ `CallExecutor`

## R2: Pool ของ Durianfun เอง

**ปัญหา:** ถ้าไม่เก็บ pool เหล่านี้ กราฟ ราคา และประวัติเทรดจะค้างตั้งแต่ตอน graduate

**ดูปลายทางจริงจาก event ของตลาด** ไม่ใช่ `graduationTarget` ที่ผู้สร้างเลือกไว้ เพราะถ้าไป Kublerx ไม่สำเร็จ contract จะย้ายไป pool ของ Durianfun ให้เอง

```solidity
event Graduated(address indexed market, address indexed token, address indexed pool, uint256 kubRaised, uint256 treasuryFee, uint256 creatorReward, uint8 target);
// target: 0 = Durianfun, 1 = Kublerx
```

| เวอร์ชัน | `target = 0` ไปที่ | Event ที่ต้องเก็บ |
|---|---|---|
| V5 | pool แบบ Uniswap V3 (fee 3000, คู่ KKUB) | `Swap` มาตรฐาน V3 |
| V4.6.7 | `DurianAMMV467` หนึ่ง contract ต่อเหรียญ ใช้ KUB ไม่ใช่ KKUB | `Swapped` |

```solidity
event Swapped(address indexed trader, bool indexed kubForToken, uint256 amountIn, uint256 amountOut, uint256 fee, uint256 newReserveKub, uint256 newReserveToken);
```

- V5 ให้เพิ่ม Durian V3 factory เป็นแหล่ง `PoolCreated` อีกตัว แล้วใช้ handler เดิมของ Kublerx ได้
- V4.6.7 ให้ลงทะเบียน `Graduated.pool` เป็น contract ใหม่เมื่อ `target = 0`
- เว็บของ Durianfun ใช้ ABI ที่มีทั้ง `Swapped` และ `Swap` แบบ V2 ถ้า AMM ปล่อยทั้งคู่ ให้เก็บแค่ `Swapped` ไม่งั้นจะนับซ้ำ
- `Graduated.pool` เป็น address ว่างได้ใน V4.6.7 กรณีไม่มีสภาพคล่อง ให้ข้ามไป
- ยังไม่เคยมีเหรียญไหนไป `target = 0` จึงยังไม่มีข้อมูลจริงให้ทดสอบ ต้องใช้ log จำลอง

**ผ่านเมื่อ:** เหรียญที่ `target = 0` มี `isGraduated = 1`, `ammPool` ถูกต้อง และมีการเทรดใหม่หลัง graduate เข้า index

### V4.6.7 ที่เลือก pool ของ Durianfun (17 เหรียญ)

| Symbol | Token | Market |
|---|---|---|
| BURN | `0x0175Bf8C5560640c4529390b3eF5808871a9044A` | `0xA7fFD1Ed47da993D582f8798B586372527a1a7e1` |
| MDOGE | `0x053ABA6984E1224F104DAD834BC4B4e7C393f1A1` | `0xe95Fb02E28736808dc2e65c4BA1317a2b589eEF1` |
| POPO | `0x05c5b4E623440387c4Fa08DD769f67b499001323` | `0x6C44FC5E145b5A48440fAC8fA0dd79D1Bc3FF35F` |
| DOGE | `0x37d485364007553Ba9F3B25b093D50488DC39EE8` | `0x0455B09ce84811A739Dfb8F87b5A4B612882625E` |
| DAD | `0x3eFf34d8F9DAca21EFa37747daB396f4e655bA7e` | `0x33FA660A020bBF42bE27105D53e1b71F07B2C26B` |
| KITTY | `0x4305Ed3F3c56608774e41aE1dC5171a8DBbca641` | `0xE961aC9c63c0910EacfBAce48c01F74B703A0df8` |
| EAR | `0x4E264FfEDfBe847A30fAF91B4451a1d7141A3113` | `0xA1308F4aa9Ff510618d27A51c55b95c0B6a70405` |
| AVA | `0x50DD45938541557423Bd9F00E1A3614B331C1f24` | `0xDF6Aa6513eCd9c52251cF378EA202758c2a91dC7` |
| SHIT | `0x6107A4A3f1959D04aA48b4c722858998C35252c1` | `0xCa2f9037fe8Cb27D25AEe9323050d23d741D07B8` |
| TH1 | `0x6f68649d860003916A637931b79E44aF8c0395e2` | `0x3539BA7C123d4fF72eF47b4FD7A3441a1882F0a7` |
| PIGGY | `0x743988b3Ce649a191C4326653cfB5B0D4e2ECA57` | `0x165aE15dfE9f0D8AE14299B064eca593B69d90A7` |
| BCAT | `0x77D8cad7DD7F7764a6E1974F3FF4D1b8f7eCdd76` | `0x60D1c263c20Ec98D0Bf2F893573178a61f69cA40` |
| TWOFISH | `0x81bB8C8c50Ec65b770dC96Ba4db950Bbf12f2094` | `0xb1bf67B24372fe13b00499b19e67CB12b155B6Da` |
| KAREE | `0x85f541ED1bC0cbBec83ED4f2Cb88e6b09A66e132` | `0xe592445F43bf6670b478f969276094a4DBf60320` |
| DURIAN | `0x9a175eB6D11eb58Ba01c055B712C86E8fA8BD84F` | `0xB7AC827d068bf48226B6D51aD45C787532b78045` |
| THAI | `0xC227FA876dAc80D953a725Fa29B786FC884bd8E3` | `0xE3352f96141DC2f9fc7373218554ADF66663f33B` |
| WKUB | `0xF39CFc6619606B67517b2E2C75E3d593A89d7D96` | `0x429d00501287fb6B9b9d7ba250bB1Ca4f45Adda4` |

V5 ทั้ง 20 เหรียญเลือก Kublerx ทั้งหมด ณ วันที่ตรวจ

## R3: เหรียญรุ่นเก่า

- **`TokenCreated` คนละแบบ:** V4.5 และ V4.6.6 ไม่มี `graduationTarget` ต่อท้าย topic0 จึงไม่ตรงกับที่ indexer ใช้อยู่

```solidity
// V4.5, V4.6.6 · topic0 0xf7e8acecb8d3544fef71b7f97c2188587e324a3e2279d51915c3e067a640e88d
event TokenCreated(address indexed token, address indexed market, address indexed creator, string name, string symbol, uint256 totalSupply, uint256 timestamp);
// V4.6.7, V5 · topic0 0xfade53e2bb55ccda5abac7024cd4a210349c26b2d26f9b45f901942066860b10
event TokenCreated(address indexed token, address indexed market, address indexed creator, string name, string symbol, uint256 totalSupply, uint256 timestamp, uint8 graduationTarget);
```

- **ซื้อขายบน curve ใช้ event เดิม** พบ `TokensBought` ใน log จริงของทั้งสองรุ่น และ `TokensSold` ของ V4.6.6 ส่วน `TokensSold` ของ V4.5 ยังไม่เจอในช่วงที่ตรวจ

```solidity
event TokensBought(address indexed buyer, uint256 kubIn, uint256 tokensOut, uint256 fee, uint256 newKubRaised, uint256 price);
event TokensSold(address indexed seller, uint256 tokensIn, uint256 kubOut, uint256 fee, uint256 newKubRaised, uint256 price);
```

- **`Graduated` รุ่นเก่าอาจไม่มี `target` ต่อท้าย** เว็บของ Durianfun มี ABI ทั้งสองแบบ ให้ตรวจก่อนใช้ ตอนนี้ยังไม่มีตัวไหน graduate
- **RPC ไม่ใช่ archive:** `rpc.bitkubchain.io` ให้ `eth_getLogs` ย้อนหลังถึง block เหล่านี้ได้ แต่ `eth_getTransactionReceipt` และ `eth_call` ของ block เก่าอาจไม่ได้ ถ้า handler ต้องใช้ receipt หรืออ่าน state ย้อนหลัง ต้องใช้ RPC แบบ archive
- **หน้าเว็บ:** V4.5 ไม่มี `swapExactKubForTokens` เว็บและ router จึงซื้อขายไม่ได้ด้วย ABI ปัจจุบัน ถ้าเพิ่มเข้า index จะโชว์ได้แต่ต้องปิดปุ่มเทรดไว้ก่อน ส่วน V4.6.6 ยังไม่เคยทดสอบ

**ผ่านเมื่อ:** จำนวน `launchToken` ที่ `launchpadId = "durianfun"` เพิ่มขึ้น 27 จากเดิม

### V4.6.6 (15 เหรียญ)

| Symbol | Token | Market |
|---|---|---|
| OFFLIVE | `0x1d29512BAbA23c41e14182A465791Db0b6546C5a` | `0x5dbDb17deCcf3274E28cF4d3fbc53d8b56124DB8` |
| REMU | `0x07A3fB1AFc3628F0b7A6c5E2238142b024dc46b7` | `0xccdAddf34058B98B5D8A944C440a60e45716ecf8` |
| ROYALPOP | `0xeaBd44C5318DEc71D81429D0aa8602BD8c0ba011` | `0x22eb9e00216479e4aB47F4f215E38C75DA28A64a` |
| CUTCOIN | `0x107CC022c2b78A6D6dDd0F73d161C5DC5C96A2a7` | `0x3E1833ABD7Bfc38671D1Bc8489B13ca4b8e523F0` |
| DOI | `0x7Bf2a2E22fDe8436e793EBCd74FDe8229CCd7FFB` | `0xa60F06014a38D9A4542c5a8aA523333cF90C9314` |
| SAM | `0xeE6124BbFB1416156A5FDf5114F3A1044D3a42C1` | `0x098E8e65f554E980eA7De09e5982d6025d77dF2C` |
| WDCS | `0x285236f06CD67B054c16868294145c095535BF8a` | `0x4D24bec3dE9228A4114c6206df68515Be7D54aF7` |
| WDC | `0x5Cef0E835Bf843000b7443E6F6b054A7041796e7` | `0x015a60A95758349a6D89d035b857BC1C9Cc26B35` |
| TUNGTUNG | `0xb3Ab0c0bE9f6108f4e9146a4136F14Abfb973163` | `0xEB276f1E3cc69D0cf40349Fbe7D9fA4551d8F50e` |
| TIDHEE | `0x95c4a1129fC07DDA2Aa83a45c0008939032Fc77E` | `0xb87dEecd11aBFBD2aF46274beE6A722eA0E1F927` |
| TGC | `0x045eEF8022c68e901CC48b458de55958Eb7F41d3` | `0x36a73D010884aE2dc9538aE9867cdd8C7dF39B7D` |
| DEAR | `0x474435dF19b469452444e4d69707dAa326D0eB24` | `0xb1B620B963eE61dC38462C6f468dB88eB599A8d6` |
| AIRX | `0xf3691092183c123908Eec2716DDAc14C8aE054Da` | `0x9eAB017F224e073651e6bf3C1B77EA089ed56526` |
| CHUD | `0x45F8f91Fa6F08040013557e049C8521073dbb697` | `0xC62DAe05e897BE439a675C34518E94bBfD586a33` |
| MIYAKO | `0xcE161cC092aEc07bF4434cD6711b1af98858042c` | `0x33E9400642231db4e09FA6D6E2A60bF05592F7D5` |

### V4.5 (12 เหรียญ)

| Symbol | Token | Market |
|---|---|---|
| LOCATION | `0xE3bB10d74ff4cc0264A913f57368188Dae10452F` | `0x6Ca7DE7dE292A868a677687075694E2812B612e4` |
| CHUDBOB | `0x5d9cc4aCDDAdfC7E71E580c1b14d6A4E5a1A04c3` | `0x72ac9Ffaa4B9be7E4d73254Af30094890fb5BBa5` |
| SNIM | `0x05E4b79c6Fa2ad7b1F4371B7E02dE2d5ef8e9033` | `0x2F2f8c34Fb3ED7f1DF3e02f92C8c40d23c44EC4e` |
| HERECOIN | `0x3224F63A35063f17e59039Ef90b1735a083B3156` | `0x3BFD5D863C8238AccB2073Ca53C322C7EB334a5B` |
| SON | `0x319B61272FB78baCB4d6CFDDE8607A9707F3748c` | `0x0179683fe7448B638dDeeD50E875Bf9186F170cf` |
| 580 | `0x383F335e8DcBE6b1b71465A86f0660DBc78d4033` | `0xFACf14414e7a806541bc13aB97E435e0d6B1A335` |
| KFC | `0x6857E3a1ccFFEF567b37aF4507774ED25C046E0B` | `0x60636c13D8E7811419B0B14cD2FF34533493c39D` |
| BTW | `0xFFCd15A1d133299EfeD13A3ee2149b3c8fbc9Be0` | `0x23f192238372288Da7331b84dE2eA1Eab230106C` |
| DTE | `0x94bB9e2eE0703FF6E4386f25f0C2883F5937EeAD` | `0x9957e4f3183820ddCb0FF117Bf925B7c7CbE9480` |
| TAWAKE | `0x61B4eA0216161D8B3bCD782324150dFCe6eC8f0A` | `0x90d90BC040bD41d1972065127C8F26B134ac4799` |
| NERD | `0x756e2F4272A934B95d29fd056Aa511fC9Ec76479` | `0x4fc24fd0CD9285951be1dBa6DbC78913B976f4fD` |
| FIRST | `0x8Ab58A4Fe5bAc1Cb3ABA95300Af063571381BcAB` | `0x9A4020d64818705A17E4fb255e7554D9FBe44853` |
