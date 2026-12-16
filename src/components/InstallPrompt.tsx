import { useState } from 'react'
import { FaDownload, FaTimes } from 'react-icons/fa'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'

export default function InstallPrompt() {
  const { canInstall, installed, triggerInstall } = useInstallPrompt()
  const [dismissed, setDismissed] = useState(false)

  // Hide if already installed, no prompt available, or user dismissed
  if (installed || !canInstall || dismissed) return null

  return (
    <div style={{
      position: 'fixed',
      bottom: 24,
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: 9999,
      background: 'linear-gradient(135deg, #1a1a35, #12122a)',
      border: '1px solid rgba(255,28,142,0.4)',
      borderRadius: 14,
      padding: '14px 20px',
      display: 'flex',
      alignItems: 'center',
      gap: 14,
      boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
      whiteSpace: 'nowrap',
      maxWidth: '90vw',
    }}>
      <img src="/pwa-192x192.png" alt="Chronos" style={{ width: 36, height: 36, borderRadius: 8, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ color: '#fff', fontWeight: 700, fontSize: 14, margin: 0 }}>Install Chronos</p>
        <p style={{ color: '#9090b0', fontSize: 12, margin: 0 }}>Add to your desktop for quick access</p>
      </div>
      <button
        onClick={triggerInstall}
        style={{
          background: 'var(--pink)',
          border: 'none',
          borderRadius: 8,
          color: '#fff',
          fontWeight: 700,
          fontSize: 13,
          padding: '8px 14px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexShrink: 0,
        }}
      >
        <FaDownload size={11} /> Install
      </button>
      <button
        onClick={() => setDismissed(true)}
        style={{ background: 'none', border: 'none', color: '#606070', cursor: 'pointer', padding: 4, flexShrink: 0 }}
      >
        <FaTimes size={14} />
      </button>
    </div>
  )
}
