import { useState, useEffect, useRef } from 'react'
import { FaGithub, FaHeart, FaCheckCircle, FaExternalLinkAlt, FaTimes, FaShieldAlt } from 'react-icons/fa'
import { FaXTwitter } from 'react-icons/fa6'
import { NETWORKS } from '@/lib/web3'

type ModalType = 'security' | 'contracts' | 'docs' | null

// ── Security checklist ────────────────────────────────────────────────────────
const CHECKS = [
  {
    title: 'Non-custodial',
    detail: 'Your private keys never leave your wallet. Chronos never holds your funds and cannot move anything without your signature in your own wallet.',
  },
  {
    title: 'No token approvals required',
    detail: 'HEX staking, HDRN minting, and COM claiming are all direct contract calls. No approve() transactions — no unlimited approvals sitting on your wallet.',
  },
  {
    title: 'Read-only until you sign',
    detail: 'The site only reads publicly available on-chain data until you explicitly confirm a transaction inside your own wallet. Nothing is submitted without your signature.',
  },
  {
    title: 'Hardcoded, verified contract addresses',
    detail: 'The app connects only to the known HEX, Hedron, and Communis contracts. Addresses are compiled into the app — no server, URL parameter, or user input can change where transactions are sent.',
  },
  {
    title: 'Network check on every transaction',
    detail: 'Before any transaction fires, the app verifies your wallet is on the correct chain (Ethereum or PulseChain). Both chains share contract addresses — a wrong-chain transaction would spend the wrong asset.',
  },
  {
    title: 'No backend, no database, no admin keys',
    detail: 'Chronos runs entirely in your browser. There is no Chronos server, no database of users, and no admin key. The only outside services it talks to are public blockchain nodes, CoinGecko (for USD prices), and WalletConnect if you connect that way.',
  },
  {
    title: 'No fees, no middleman',
    detail: 'Chronos adds no fee to any transaction and never sends anything to a Chronos-owned address. On COM claims, you are set as your own referrer, so the 1% Communis referral bonus goes to you, not to us.',
  },
  {
    title: 'Transaction hash verified before re-broadcast',
    detail: 'If a transaction is relayed to additional RPC nodes to speed up confirmation, the raw bytes are decoded and their hash verified first. A compromised RPC endpoint cannot substitute a different transaction.',
  },
  {
    title: 'Gas fee sanity check',
    detail: 'Fee estimates from the RPC are cross-checked against an independent gas price reading. If the two figures diverge by more than 10×, the estimate is rejected and the wallet chooses the fee — protecting against inflated gas from a bad endpoint.',
  },
]

// ── Verify it yourself ─────────────────────────────────────────────────────
const VERIFY_STEPS = [
  { title: 'Check the address bar', detail: 'The only official site is chronosvault.finance. Copycat sites are common in crypto — bookmark the real one and use your bookmark.' },
  { title: 'Read your wallet before you sign', detail: 'Every Chronos transaction goes to one of the three contracts in the Contracts list (HEX, Hedron, or Communis) and sends 0 ETH/PLS. If your wallet ever shows a different address, a value being sent, or an "approve" / "set approval" request — reject it.' },
  { title: 'Start small', detail: 'Trying Chronos for the first time? Make a small stake first, watch it show up on PulseScan or Etherscan, then do the real one.' },
  { title: 'Check your approvals anytime', detail: 'Chronos never asks for token approvals. You can confirm that yourself at revoke.cash — connect your wallet and you will see Chronos has no access to your tokens.' },
]

// ── What Chronos can't protect you from ────────────────────────────────────
const LIMITS = [
  'Risks in the HEX, Hedron, or Communis contracts themselves. Chronos is just a window into them — it did not write them and cannot change them.',
  'Fake sites, fake support accounts, or anyone asking for your seed phrase. Chronos will never DM you or ask for your seed phrase.',
  'HEX rules: ending a stake early has a penalty, and unclaimed HDRN or COM is lost when a stake ends.',
  'Network gas fees, which are set by Ethereum or PulseChain, not by Chronos.',
]

// ── Contract list ──────────────────────────────────────────────────────────
const CONTRACTS = [
  {
    label: 'HEX',
    address: NETWORKS.ethereum.hexAddress,
    ethUrl: `https://etherscan.io/address/${NETWORKS.ethereum.hexAddress}`,
    plsUrl: `https://scan.pulsechain.com/address/${NETWORKS.pulse.hexAddress}`,
  },
  {
    label: 'Hedron (HDRN)',
    address: NETWORKS.ethereum.hedronAddress,
    ethUrl: `https://etherscan.io/address/${NETWORKS.ethereum.hedronAddress}`,
    plsUrl: `https://scan.pulsechain.com/address/${NETWORKS.pulse.hedronAddress}`,
  },
  {
    label: 'Communis (COM)',
    address: NETWORKS.ethereum.comAddress,
    ethUrl: `https://etherscan.io/address/${NETWORKS.ethereum.comAddress}`,
    plsUrl: `https://scan.pulsechain.com/address/${NETWORKS.pulse.comAddress}`,
  },
]

// ── Docs content ───────────────────────────────────────────────────────────
const GUIDE_STEPS = [
  { title: 'Connect your wallet', detail: 'Click Connect Wallet and pick Internet Money, ZKX, MetaMask or any wallet through WalletConnect. On a phone, open chronosvault.finance inside your wallet app\'s browser.' },
  { title: 'Pick your network', detail: 'Use the network menu at the top to switch between PulseChain and Ethereum. Your balances update for that chain.' },
  { title: 'Stake HEX', detail: 'In the Stake section, enter an amount and pick an end date or number of days (up to 5,555). Check the Stake Summary, then click Stake and confirm in your wallet.' },
  { title: 'Claim HDRN and COM', detail: 'In Active Stakes, use Claim HDRN any time while a stake is running, and Claim COM Start the day after it begins. Claim COM End appears when a 365+ day stake matures.' },
  { title: 'End a stake', detail: 'When a stake matures, click End Stake. Chronos reminds you to claim any HDRN and COM first so nothing is left behind.' },
]

const DOCS_SECTIONS = [
  {
    title: 'HEX Staking',
    color: '#ff8cbc',
    items: [
      { q: 'Is Chronos safe to use?', a: 'Chronos never holds your funds, never asks for token approvals, and adds no fees. Every transaction goes straight from your wallet to the HEX, Hedron, or Communis contract, and nothing happens without your signature. See the Security Report in the footer for the full list and how to check it yourself.' },
      { q: 'What is HEX?', a: 'HEX is a certificate-of-deposit token on Ethereum and PulseChain. You lock (stake) HEX for a chosen duration and earn interest paid in more HEX.' },
      { q: 'How do I stake?', a: 'Connect your wallet, go to the Stake HEX section, enter an amount and duration, then confirm in your wallet. Your stake appears in Active Stakes when it confirms.' },
      { q: 'How do I end a stake?', a: 'Find the stake in Active Stakes, click End Stake once it has matured. The modal will prompt you to claim HDRN and COM first so you don\'t miss rewards.' },
      { q: 'What happens if I end a stake early?', a: 'Ending a stake before its end date incurs an early-end penalty. The penalty reduces as you approach the halfway point, then increases again past halfway.' },
    ],
  },
  {
    title: 'Hedron (HDRN)',
    color: '#57b4f3',
    items: [
      { q: 'What is HDRN?', a: 'Hedron is a token minted against active HEX stakes. Every day your stake is active, it earns more HDRN — it\'s a yield layer on top of HEX.' },
      { q: 'How do I claim HDRN?', a: 'Click Claim HDRN on any active stake. You can claim as many times as you like while the stake is running — HDRN accumulates each day.' },
      { q: 'Is there a deadline?', a: 'Yes — you can only claim HDRN while the stake is active. Once the stake is ended, any unclaimed HDRN is gone forever.' },
    ],
  },
  {
    title: 'Communis (COM)',
    color: '#ffb413',
    items: [
      { q: 'What is COM?', a: 'Communis is a token that rewards long-term HEX stakers. Stakes of 180 days or more with at least 10,000 T-Shares qualify.' },
      { q: 'What is the COM Start Bonus?', a: 'A one-time upfront payout claimable the day after your stake begins. Each stake can only claim it once. Claim it here using the Claim COM Start button.' },
      { q: 'What is the COM End Bonus?', a: 'For stakes of 365 days or more, an additional bonus becomes claimable within 37 days after the stake\'s due date — but before you call End Stake. The end bonus is not extra on top of the start bonus; both together equal your total COM allocation for the stake.' },
      { q: 'How do I claim both?', a: 'The Claim COM Start button appears on your active stake immediately. The Claim COM End button appears only when your stake has matured and you are within the 37-day window. The End Stake confirmation modal also shows both buttons so you can\'t miss them.' },
      { q: 'What if I end the stake without claiming?', a: 'Once End Stake is called, unclaimed COM bonuses for that stake are lost. Always claim HDRN and COM before ending.' },
    ],
  },
  {
    title: 'External Resources',
    color: 'var(--text2)',
    items: [
      { q: 'HEX official site', a: 'hex.com — official HEX documentation and tools.' },
      { q: 'Hedron', a: 'hedron.pro — Hedron protocol documentation.' },
      { q: 'Communis', a: 'communis.app — Communis protocol documentation.' },
      { q: 'Support', a: 'Follow @ChronosVault_ on X for announcements and support.' },
    ],
  },
]

// ── Modal shell ────────────────────────────────────────────────────────────
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const titleId = 'modal-title-' + title.toLowerCase().replace(/[^a-z]+/g, '-')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prevFocus = document.activeElement as HTMLElement | null
    closeRef.current?.focus({ preventScroll: true })
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      prevFocus?.focus?.({ preventScroll: true })
    }
  }, [onClose])
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--bg2, #0f1120)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 16,
          width: '100%', maxWidth: 720, overscrollBehavior: 'contain',
          maxHeight: '88vh', overflowY: 'auto',
          padding: '28px 28px 32px',
        }}
        onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-labelledby={titleId}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 8,
              background: 'linear-gradient(135deg, rgba(57,224,58,0.18), rgba(57,224,58,0.06))',
              border: '1px solid rgba(57,224,58,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>
              <FaShieldAlt style={{ color: 'var(--green)', fontSize: 15 }} />
            </div>
            <h2 id={titleId} style={{ color: '#fff', fontWeight: 800, fontSize: 20, margin: 0 }}>{title}</h2>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 10, width: 44, height: 44, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text3)', flexShrink: 0,
            }}
          >
            <FaTimes />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

// ── Security modal content ────────────────────────────────────────────────────
function SecurityContent() {
  return (
    <>
      <p style={{ color: 'var(--text2)', fontSize: 13, lineHeight: 1.65, marginBottom: 20 }}>
        Chronos is a client-side interface for interacting with third-party smart contracts. The points below describe what this site does and doesn't do. This is our own review of the Chronos code, not a third-party audit, and it does not cover the HEX, Hedron, or Communis contracts themselves.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
        {CHECKS.map((c, i) => (
          <div key={i} className="hex-card" style={{ padding: '14px 16px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <FaCheckCircle style={{ color: 'var(--green)', fontSize: 14, flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ color: '#fff', fontWeight: 700, fontSize: 13, marginBottom: 3 }}>{c.title}</p>
              <p style={{ color: 'var(--text2)', fontSize: 12, lineHeight: 1.55 }}>{c.detail}</p>
            </div>
          </div>
        ))}
      </div>
      <h3 style={sectionHeading}>Verify it yourself</h3>
      <p style={{ color: 'var(--text2)', fontSize: 12, lineHeight: 1.6, margin: '0 0 10px' }}>
        Chronos is open source. Read the code, rebuild it with Node 22, and compare the file fingerprints in HASHES.txt with this site:{' '}
        <a href="https://github.com/chronos-hex-staking/chronos" target="_blank" rel="noreferrer" style={{ color: '#93c5fd' }}>github.com/chronos-hex-staking/chronos</a>
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
        {VERIFY_STEPS.map((v, i) => (
          <div key={i} style={{ padding: '12px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <p style={{ color: '#fff', fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{i + 1}. {v.title}</p>
            <p style={{ color: 'var(--text2)', fontSize: 12, lineHeight: 1.6 }}>{v.detail}</p>
          </div>
        ))}
      </div>

      <h3 style={sectionHeading}>What Chronos can't protect you from</h3>
      <ul style={{ margin: '0 0 20px', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {LIMITS.map((l, i) => (
          <li key={i} style={{ color: 'var(--text2)', fontSize: 12, lineHeight: 1.6, listStyle: 'disc' }}>{l}</li>
        ))}
      </ul>

      <h3 style={sectionHeading}>Who built Chronos</h3>
      <div style={{ padding: '12px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', marginBottom: 20 }}>
        <p style={{ color: 'var(--text2)', fontSize: 12, lineHeight: 1.6, margin: 0 }}>
          Chronos was built by{' '}
          <a href="https://x.com/PapaSiah369" target="_blank" rel="noreferrer" style={{ color: '#93c5fd' }}>@PapaSiah369</a>
          , founder of{' '}
          <a href="https://librexconsulting.com/" target="_blank" rel="noreferrer" style={{ color: '#93c5fd' }}>LIBREX Crypto Consulting</a>
          , and a HEX staker since 2021. Questions? Reach out on X at{' '}
          <a href="https://x.com/ChronosVault_" target="_blank" rel="noreferrer" style={{ color: '#93c5fd' }}>@ChronosVault_</a>.
        </p>
        <p style={{ color: 'var(--text3)', fontSize: 12, lineHeight: 1.6, margin: '10px 0 0' }}>
          Not to be confused with: Chronos (chronosvault.finance) has no connection to the "Chronos Vault" multi-chain security project (chronosvault.org) or its CVT token.
        </p>
      </div>

      <div style={{
        padding: '12px 16px', borderRadius: 10,
        background: 'rgba(255,180,19,0.05)', border: '1px solid rgba(255,180,19,0.2)',
      }}>
        <p style={{ color: '#ffb413', fontSize: 12, lineHeight: 1.6, margin: 0 }}>
          <strong style={{ color: '#ffd060' }}>Scope:</strong> This covers the Chronos frontend only. HEX, Hedron, and Communis are independent contracts — review their code and audits separately.{' '}
          <strong style={{ color: '#ffd060' }}>Not financial advice. Use at your own risk.</strong>
        </p>
      </div>
    </>
  )
}

const sectionHeading: React.CSSProperties = { color: '#fff', fontWeight: 700, fontSize: 15, margin: '4px 0 12px', borderBottom: '1px solid rgba(255,255,255,0.07)', paddingBottom: 8 }

// ── Contracts modal content ────────────────────────────────────────────────
function ContractsContent() {
  return (
    <>
      <p style={{ color: 'var(--text2)', fontSize: 13, lineHeight: 1.65, marginBottom: 20 }}>
        These are the only contracts Chronos interacts with. Verify them independently before using the app. HEX, Hedron, and Communis share the same address on both Ethereum and PulseChain.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {CONTRACTS.map(c => (
          <div key={c.label} style={{
            padding: '14px 16px', borderRadius: 10,
            background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)',
          }}>
            <p style={{ color: '#fff', fontWeight: 700, fontSize: 14, marginBottom: 8 }}>{c.label}</p>
            <code style={{
              display: 'block', color: '#ff8cbc', fontSize: 11, fontFamily: 'monospace',
              wordBreak: 'break-all', marginBottom: 10, letterSpacing: '0.02em',
            }}>
              {c.address}
            </code>
            <div style={{ display: 'flex', gap: 16 }}>
              <a href={c.ethUrl} target="_blank" rel="noreferrer" style={{
                color: 'var(--text3)', fontSize: 12, display: 'flex', alignItems: 'center',
                gap: 4, textDecoration: 'none', fontWeight: 600,
              }}
                onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = '#6ea8fe')}
                onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'var(--text3)')}
              >
                Etherscan <FaExternalLinkAlt size={9} />
              </a>
              <a href={c.plsUrl} target="_blank" rel="noreferrer" style={{
                color: 'var(--text3)', fontSize: 12, display: 'flex', alignItems: 'center',
                gap: 4, textDecoration: 'none', fontWeight: 600,
              }}
                onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = '#a78bfa')}
                onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'var(--text3)')}
              >
                PulseScan <FaExternalLinkAlt size={9} />
              </a>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

// ── Docs modal content ─────────────────────────────────────────────────────
function DocsContent({ focus }: { focus: 'guide' | 'faq' | null }) {
  useEffect(() => {
    if (!focus) return
    const el = document.getElementById('docs-' + focus)
    el?.scrollIntoView({ block: 'start' })
  }, [focus])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div id="docs-guide" style={{ scrollMarginTop: 8 }}>
        <h3 style={{ color: 'var(--green)', fontWeight: 700, fontSize: 15, marginBottom: 12, borderBottom: '1px solid rgba(255,255,255,0.07)', paddingBottom: 8 }}>
          Quick Start Guide
        </h3>
        <ol style={{ display: 'flex', flexDirection: 'column', gap: 8, listStyle: 'none', padding: 0, margin: 0 }}>
          {GUIDE_STEPS.map((g, i) => (
            <li key={i} style={{ padding: '12px 14px', borderRadius: 8, background: 'rgba(57,224,58,0.04)', border: '1px solid rgba(57,224,58,0.18)' }}>
              <p style={{ color: '#fff', fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{i + 1}. {g.title}</p>
              <p style={{ color: 'var(--text2)', fontSize: 12, lineHeight: 1.6 }}>{g.detail}</p>
            </li>
          ))}
        </ol>
      </div>
      {DOCS_SECTIONS.map((section, si) => (
        <div key={section.title} id={si === 0 ? 'docs-faq' : undefined} style={{ scrollMarginTop: 8 }}>
          <h3 style={{ color: section.color, fontWeight: 700, fontSize: 15, marginBottom: 12, borderBottom: `1px solid rgba(255,255,255,0.07)`, paddingBottom: 8 }}>
            {section.title}
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {section.items.map((item, i) => (
              <div key={i} style={{ padding: '12px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
                <p style={{ color: '#fff', fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{item.q}</p>
                <p style={{ color: 'var(--text2)', fontSize: 12, lineHeight: 1.6 }}>{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Footer ─────────────────────────────────────────────────────────────────
// Each popup has its own shareable link, e.g. chronosvault.finance/#security
const HASHES: Record<string, { modal: Exclude<ModalType, null>; focus: 'guide' | 'faq' | null }> = {
  '#docs': { modal: 'docs', focus: null },
  '#faq': { modal: 'docs', focus: 'faq' },
  '#guide': { modal: 'docs', focus: 'guide' },
  '#contracts': { modal: 'contracts', focus: null },
  '#security': { modal: 'security', focus: null },
}

export default function Footer() {
  const [modal, setModal] = useState<ModalType>(null)
  const [docsFocus, setDocsFocus] = useState<'guide' | 'faq' | null>(null)
  const currentYear = new Date().getFullYear()

  useEffect(() => {
    const sync = () => {
      const h = HASHES[window.location.hash.toLowerCase()]
      if (h) { setModal(h.modal); setDocsFocus(h.focus) } else { setModal(null) }
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  const closeModal = () => {
    setModal(null)
    if (HASHES[window.location.hash.toLowerCase()]) {
      history.replaceState(null, '', window.location.pathname + window.location.search)
    }
  }

  const linkStyle: React.CSSProperties = {
    background: 'none', border: 'none', padding: '12px 0', margin: '-12px 0', cursor: 'pointer',
    color: 'var(--text3, #9ca3af)', fontSize: '0.875rem', textAlign: 'left',
    transition: 'color 0.15s', display: 'inline-block', minHeight: 44, lineHeight: '20px', textDecoration: 'none',
  }
  const hover = {
    onMouseEnter: (e: React.MouseEvent) => ((e.currentTarget as HTMLElement).style.color = '#93c5fd'),
    onMouseLeave: (e: React.MouseEvent) => ((e.currentTarget as HTMLElement).style.color = 'var(--text3, #9ca3af)'),
  }

  return (
    <>
      <footer className="border-t border-white/10 bg-white/5 backdrop-blur-md mt-12">
        <div className="footer-inner container mx-auto px-4 py-8 md:py-12">
          <div className="footer-grid grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-8 mb-8">
            {/* Brand */}
            <div>
              <h3 className="gradient-text text-xl font-bold mb-3">Chronos</h3>
              <p className="text-sm text-gray-400">
                The most user-friendly protocol for HEX staking, COM, and Hedron claiming.
              </p>
            </div>

            {/* Protocol links */}
            <div>
              <h4 className="font-semibold mb-3 text-sm">Protocol</h4>
              <ul className="space-y-3 text-sm text-gray-400">
                <li>
                  <a href="#docs" style={linkStyle} {...hover}>Docs</a>
                </li>
                <li>
                  <a href="#contracts" style={linkStyle} {...hover}>Contracts</a>
                </li>
                <li>
                  <a href="#security" style={linkStyle} {...hover}>Security Report</a>
                </li>
              </ul>
            </div>

            {/* Resources */}
            <div>
              <h4 className="font-semibold mb-3 text-sm">Resources</h4>
              <ul className="space-y-3 text-sm text-gray-400">
                <li>
                  <a href="#faq" style={linkStyle} {...hover}>FAQ</a>
                </li>
                <li>
                  <a href="#guide" style={linkStyle} {...hover}>Guide</a>
                </li>
                <li>
                  <a href="https://x.com/ChronosVault_" target="_blank" rel="noreferrer"
                    style={linkStyle} {...hover}>Support</a>
                </li>
              </ul>
            </div>

            {/* Follow Us */}
            <div>
              <h4 className="font-semibold mb-3 text-sm">Follow Us</h4>
              <div className="flex gap-6">
                <a href="https://x.com/ChronosVault_" target="_blank" rel="noreferrer" aria-label="Chronos on X"
                  className="text-gray-400 hover:text-white transition-colors text-xl"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, margin: '-12px' }}>
                  <FaXTwitter />
                </a>
                <a href="https://github.com/chronos-hex-staking/chronos" target="_blank" rel="noreferrer" aria-label="Chronos source code on GitHub"
                  className="text-gray-400 hover:text-white transition-colors text-xl"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, margin: '-12px' }}>
                  <FaGithub />
                </a>
              </div>
            </div>
          </div>

          {/* Divider */}
          <div className="border-t border-white/10 pt-8">
            <p className="text-center text-sm text-gray-400 flex items-center justify-center gap-2">
              Made with <FaHeart className="text-red-500" /> by Chronos Team © {currentYear}
            </p>
            <p className="text-center text-xs text-gray-500 mt-2">
              Always DYOR. Not financial advice. Use at your own risk.
            </p>
            <p className="text-center text-xs text-gray-500 mt-2">
              Open source ·{' '}
              <a href="https://github.com/chronos-hex-staking/chronos" target="_blank" rel="noreferrer"
                className="hover:text-white transition-colors" style={{ textDecoration: 'underline', textUnderlineOffset: 2, display: 'inline-block', padding: '10px 2px', margin: '-10px 0' }}>
                View the code on GitHub
              </a>
            </p>
          </div>
        </div>
      </footer>

      {/* ── Modals ── */}
      {modal === 'security' && (
        <Modal title="Security Report" onClose={closeModal}>
          <SecurityContent />
        </Modal>
      )}
      {modal === 'contracts' && (
        <Modal title="Contract Addresses" onClose={closeModal}>
          <ContractsContent />
        </Modal>
      )}
      {modal === 'docs' && (
        <Modal title="Documentation" onClose={closeModal}>
          <DocsContent focus={docsFocus} />
        </Modal>
      )}
    </>
  )
}
