import { FaShieldAlt, FaExternalLinkAlt, FaCheckCircle } from 'react-icons/fa'
import { NETWORKS } from '@/lib/web3'

const checks: { title: string; detail: string }[] = [
  {
    title: 'Non-custodial',
    detail: 'Your private keys never leave your wallet. This app cannot move, approve, or access your funds in any way.',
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
    detail: 'This is a fully client-side dApp. There is no server holding your data, no admin private key, no pause function, and no upgradeable proxy on this frontend.',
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

const contracts = [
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

export default function AuditReport() {
  return (
    <section id="audit-report" style={{ maxWidth: 960, margin: '0 auto', padding: '56px 16px 40px' }}>

      {/* ── Section header ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 6 }}>
        <div style={{
          width: 42, height: 42, borderRadius: 10, flexShrink: 0,
          background: 'linear-gradient(135deg, rgba(57,224,58,0.18), rgba(57,224,58,0.06))',
          border: '1px solid rgba(57,224,58,0.35)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <FaShieldAlt style={{ color: 'var(--green)', fontSize: 18 }} />
        </div>
        <div>
          <h2 style={{ color: '#fff', fontWeight: 800, fontSize: 22, margin: 0, lineHeight: 1.2 }}>
            Security &amp; Audit Report
          </h2>
          <p style={{ color: 'var(--text3)', fontSize: 12, margin: '3px 0 0', letterSpacing: '0.03em' }}>
            Frontend dApp — last reviewed November 2026
          </p>
        </div>
      </div>

      <p style={{ color: 'var(--text2)', fontSize: 14, lineHeight: 1.65, margin: '16px 0 32px', maxWidth: 680 }}>
        Chronos is a client-side interface that talks to third-party smart contracts. The checks below describe what this frontend does and doesn't do — not an audit of the underlying HEX, Hedron, or Communis protocols. Contract addresses are listed at the bottom so you can verify them independently.
      </p>

      {/* ── Checklist — 2-col on large screens ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))',
        gap: 10,
        marginBottom: 36,
      }}>
        {checks.map((c, i) => (
          <div key={i} className="hex-card" style={{
            padding: '16px 18px',
            display: 'flex', gap: 14, alignItems: 'flex-start',
          }}>
            <FaCheckCircle style={{ color: 'var(--green)', fontSize: 16, flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ color: '#fff', fontWeight: 700, fontSize: 14, marginBottom: 5 }}>{c.title}</p>
              <p style={{ color: 'var(--text2)', fontSize: 13, lineHeight: 1.55 }}>{c.detail}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Contract addresses ── */}
      <div className="hex-card" style={{ padding: '20px 24px', marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text3)' }}>
            Contract Addresses
          </span>
          <span style={{ fontSize: 11, color: 'var(--text3)' }}>— verify these independently before using the app</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {contracts.map(c => (
            <div key={c.label} style={{
              display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
              padding: '10px 14px', borderRadius: 8,
              background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)',
            }}>
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 13, minWidth: 120, flexShrink: 0 }}>
                {c.label}
              </span>
              <code style={{
                color: '#ff8cbc', fontSize: 12, fontFamily: 'monospace', flex: 1,
                wordBreak: 'break-all', letterSpacing: '0.02em',
              }}>
                {c.address}
              </code>
              <div style={{ display: 'flex', gap: 12, flexShrink: 0 }}>
                <a
                  href={c.ethUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--text3)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, textDecoration: 'none', fontWeight: 600, transition: 'color 0.15s' }}
                  onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = '#6ea8fe')}
                  onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'var(--text3)')}
                >
                  Etherscan <FaExternalLinkAlt size={9} />
                </a>
                <a
                  href={c.plsUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--text3)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, textDecoration: 'none', fontWeight: 600, transition: 'color 0.15s' }}
                  onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = '#a78bfa')}
                  onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'var(--text3)')}
                >
                  PulseScan <FaExternalLinkAlt size={9} />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Scope disclaimer ── */}
      <div style={{
        padding: '14px 20px', borderRadius: 10,
        background: 'rgba(255,180,19,0.05)',
        border: '1px solid rgba(255,180,19,0.2)',
      }}>
        <p style={{ color: '#ffb413', fontSize: 13, lineHeight: 1.6, margin: 0 }}>
          <strong style={{ color: '#ffd060' }}>Scope:</strong>{' '}
          This report covers the Chronos frontend application only. HEX, Hedron (HDRN), and Communis (COM) are independent third-party smart contracts with their own codebases and histories — we encourage you to review their published code and any third-party audits before interacting with them.{' '}
          <strong style={{ color: '#ffd060' }}>This is not financial advice. Use at your own risk.</strong>
        </p>
      </div>

    </section>
  )
}
