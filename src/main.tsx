import '@/styles/index.css'
import React from 'react'
import { registerSW } from 'virtual:pwa-register'

// Registers the service worker and keeps it current. registerType:'autoUpdate'
// (vite.config.ts) makes each new SW call skipWaiting()+clientsClaim() so it
// takes control immediately instead of waiting for every tab to close — but
// clientsClaim alone does NOT refresh an already-open tab's in-memory JS, so
// without the reload below, a returning visitor's tab can end up running old
// app code against a service worker that's already serving the NEW deploy's
// asset manifest, i.e. exactly the "site won't load" failure this replaces:
// the previous fix here unregistered the service worker on every single page
// load (not just on update), which fought vite-plugin-pwa's own registration
// on every visit — and it never even ran anyway, since site's CSP has no
// 'unsafe-inline' for script-src and that fix lived in an inline <script> tag.
registerSW({ immediate: true })
if ('serviceWorker' in navigator) {
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return
    reloaded = true
    window.location.reload()
  })
}

import ReactDOM from 'react-dom/client'
import { WagmiConfig } from 'wagmi'
import App from '@/App'
import ErrorBoundary from '@/components/ErrorBoundary'
import { wagmiConfig } from '@/lib/wallet'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WagmiConfig config={wagmiConfig}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </WagmiConfig>
  </React.StrictMode>,
)
