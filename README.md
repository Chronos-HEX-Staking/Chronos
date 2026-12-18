# Chronos

Chronos is the web app behind [chronosvault.finance](https://chronosvault.finance). It lets you work with your own native HEX stakes on PulseChain and Ethereum from one screen:

- **Start a HEX stake** (1 to 5,555 days) by calling `stakeStart` on the HEX contract.
- **End a HEX stake** by calling `stakeEnd` on the HEX contract.
- **Claim Hedron (HDRN)** for your active stakes by calling `mintNative` on the Hedron contract.
- **Claim Communis (COM) start and end bonuses** by calling `mintStartBonus` and `mintEndBonus` on the Communis contract.
- **See your balances and stakes**, read straight from the chain.

Chronos is a client-only site. It has no server, no database, no admin keys and no contracts of its own. Every transaction is built in your browser and goes from your own wallet directly to the HEX, Hedron or Communis contract, and nothing is sent until you confirm it in your wallet. Chronos never holds your funds, never asks for token approvals and adds no fee.

This repository is published so anyone can read the code and check that the live site is built from it.

## Contracts it talks to

These addresses are hardcoded in [`src/lib/web3.ts`](src/lib/web3.ts). Each contract has the same address on Ethereum and PulseChain.

| Contract | Address | Calls Chronos can send | Explorers |
|---|---|---|---|
| HEX | `0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39` | `stakeStart`, `stakeEnd` | [PulseScan](https://scan.pulsechain.com/address/0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39) · [Etherscan](https://etherscan.io/address/0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39) |
| Hedron (HDRN) | `0x3819f64f282bf135d62168C1e513280dAF905e06` | `mintNative` | [PulseScan](https://scan.pulsechain.com/address/0x3819f64f282bf135d62168C1e513280dAF905e06) · [Etherscan](https://etherscan.io/address/0x3819f64f282bf135d62168C1e513280dAF905e06) |
| Communis (COM) | `0x5A9780Bfe63f3ec57f01b087cD65BD656C9034A8` | `mintStartBonus`, `mintEndBonus` | [PulseScan](https://scan.pulsechain.com/address/0x5A9780Bfe63f3ec57f01b087cD65BD656C9034A8) · [Etherscan](https://etherscan.io/address/0x5A9780Bfe63f3ec57f01b087cD65BD656C9034A8) |

Everything else it does with these contracts is a read (`balanceOf`, `stakeCount`, `stakeLists`, `currentDay`, `globals`, `dailyDataRange`, and Communis's own payout functions).

On PulseChain, Chronos uses the native Communis contract above, not the bridged "Communis from Ethereum" token, which cannot mint bonuses.

On COM claims, Chronos sets you as your own referrer, so the 1% referral bonus that Communis pays goes to you. It mints everything to your wallet and stakes none of it inside Communis.

The connect-wallet screen also shows a donation address, `0xf168b45cd51cbb5e3b41a2bba2cb2e0cca6d4c18`, that you can copy if you'd like to support the project. It is display-only: Chronos never sends anything to it, and no transaction it builds goes there.

| Network | Chain ID | Explorer |
|---|---|---|
| PulseChain | 369 | https://scan.pulsechain.com |
| Ethereum | 1 | https://etherscan.io |

## What else the site connects to

- **Public RPC nodes**. PulseChain: `rpc.pulsechain.com`, `rpc-pulsechain.g4mm4.io`, `pulsechain.publicnode.com`. Ethereum: `ethereum.publicnode.com`, `eth.llamarpc.com`, `rpc.ankr.com/eth`. Chronos uses them for three things:
  - to read the chain when your wallet isn't on the right network;
  - to watch for your transaction's confirmation after you send it;
  - to re-send your transaction, already signed by your wallet, to these nodes so it reaches the network faster. This can't change the transaction, and if a node already has it, nothing happens.
- **CoinGecko**, for HEX prices in USD.
- **WalletConnect**, if you connect a mobile wallet by QR code.
- **Google Fonts** (`fonts.googleapis.com`, `fonts.gstatic.com`), for the Inter font.
- **Wallet logo images**, shown in the connect-wallet list: `lh3.googleusercontent.com`, `raw.githubusercontent.com` (MetaMask), `rabby.io`, `brave.com` and `coinbase.com`.
- **Cloudflare Web Analytics** is allowed by [`public/_headers`](public/_headers) so the host can add it. It is not part of this code.

The full list of allowed sites is the Content-Security-Policy in [`public/_headers`](public/_headers).

## Security notes

This is our own review of the Chronos code. It is not a third-party audit, and it does not cover the HEX, Hedron or Communis contracts themselves, which Chronos did not write and cannot change.

**What Chronos does on chain**

- It sends only the five calls in the contracts table above, and only to those three addresses. The addresses are hardcoded in [`src/lib/web3.ts`](src/lib/web3.ts); no server, URL or user input can change them.
- Every transaction sends 0 ETH or PLS and is signed in your own wallet. Nothing goes out without your signature.
- Before it sends anything, it checks that your wallet is on the right chain (Ethereum or PulseChain), since both chains use the same addresses, and asks your wallet to switch if it isn't. If a wallet won't report which chain it's on, Chronos can't check, so the transaction goes ahead and your wallet's own confirmation screen shows the network. Check it there before you sign.
- On COM claims it sets you as your own referrer, so the 1% referral bonus goes to you.

**What it doesn't do**

- No token approvals. Chronos never sends `approve` or `setApprovalForAll`, so it never gets access to your tokens. You can confirm that at any time on a site like revoke.cash.
- No custody. It never holds your funds or your keys.
- No admin functions, no admin keys, no owner role, no upgradeable contract of its own. Chronos has no smart contract at all; it is only a web page.
- No backend, no database and no accounts. It runs entirely in your browser.
- No fees. It never sends anything to a Chronos address.

**Safety checks in the code**

- When it re-sends your signed transaction to extra RPC nodes to speed up confirmation, it decodes the raw bytes and checks the hash first, so a bad node can't swap in a different transaction.
- It cross-checks the node's gas fee estimate against a second reading and falls back to your wallet's own estimate if the two are far apart.

**Outside sites it talks to**

Public RPC nodes, CoinGecko, WalletConnect, Google Fonts and the wallet logo hosts, as listed in [What else the site connects to](#what-else-the-site-connects-to). None of them can sign or change a transaction.

Found a problem? Please open an issue in this repository, or message [@ChronosVault_](https://x.com/ChronosVault_) on X for anything sensitive.

## Verify the live site matches this code

The build is reproducible: the same code and settings produce the same files byte for byte. Vite names each output file after a hash of its contents, so if your build's file names match the live site's, the code is the same.

The production build has a WalletConnect project ID set. That ID is public by design and sits in the live site's JavaScript, so you need it to get identical files.

```bash
git clone https://github.com/Chronos-HEX-Staking/Chronos.git
cd Chronos
npm ci

# 1. Find the main script the live site loads
MAIN=$(curl -s https://chronosvault.finance/ | grep -o 'assets/index-[^"]*\.js')
echo "$MAIN"

# 2. Read the public WalletConnect project ID from it
WC_ID=$(curl -s "https://chronosvault.finance/$MAIN" | grep -oE '"[0-9a-f]{32}"' | head -1 | tr -d '"')

# 3. Build with it
VITE_WALLETCONNECT_PROJECT_ID=$WC_ID npm run build

# 4. Compare every built script and style file with the live copy
cd dist
for f in $(find assets -type f) sw.js; do
  if curl -s "https://chronosvault.finance/$f" | cmp -s - "$f"; then echo "match     $f"; else echo "DIFFERENT $f"; fi
done
```

Every line should say `match`. `index.html` is left out of step 4 because the host may add its analytics script to it.

**Use Node 22.** It's pinned in `.nvmrc` and in `package.json` (`engines`). Other Node versions can produce slightly different files and file names, even from the same code. `npm ci` installs the exact package versions in `package-lock.json`.

### Or compare the file fingerprints

[`HASHES.txt`](HASHES.txt) lists the SHA-256 of every file in the build that's deployed to chronosvault.finance. It's updated with each release. After building as above:

```bash
cd dist && find . -type f | sort | xargs sha256sum | diff - <(grep -v '^#' ../HASHES.txt) && echo "All files match"
```

## Run it locally

You need Node.js 22 (`nvm use` picks it up from `.nvmrc`).

```bash
npm ci
npm run dev
```

It opens at http://localhost:5173.

Settings are optional. To use your own RPC nodes or WalletConnect project, copy `.env.example` to `.env` and fill it in:

| Variable | What it does | Default |
|---|---|---|
| `VITE_PULSE_RPC` | Main PulseChain RPC | `https://rpc.pulsechain.com` |
| `VITE_ETHEREUM_RPC` | Main Ethereum RPC | `https://ethereum.publicnode.com` |
| `VITE_WALLETCONNECT_PROJECT_ID` | Turns on WalletConnect (QR code) wallets | off |

Never commit your `.env` file. It is already in `.gitignore`.

Other commands:

```bash
npm run build     # production build into dist/
npm run preview   # serve the production build locally
```

## Project layout

```
src/
  components/   screens and panels (staking, stakes list, HDRN and COM claims, wallet connect)
  lib/          web3.ts (contracts, addresses, transactions) and wallet.ts (wallet connections)
  store/        app state (Zustand)
  data/         T-share history used for estimates
  hooks/ types/ utils/ styles/ assets/
public/         icons, logos, 404 page and Cloudflare _headers
```

Built with React 18, TypeScript, Vite 5, Tailwind CSS, ethers.js 6, wagmi and Zustand.

## Safety

- Always check you're on **chronosvault.finance** before you connect a wallet.
- Chronos will never message you first or ask for your seed phrase or private key.
- Read what your wallet shows before you confirm. Every Chronos transaction goes to one of the three contract addresses above.
- Ending a HEX stake early or late carries penalties set by the HEX contract itself.

Nothing on this site or in this repository is financial advice.

## Contact

- X: [@ChronosVault_](https://x.com/ChronosVault_)
- Questions or problems with the code: open an issue in this repository.

## License

[MIT](LICENSE)
