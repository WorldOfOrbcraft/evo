import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Orbcraft's tokens, page base and component looks (0.27, all in @layer oc.*), the dark-scientific preset, then Evo's
// own --oc-* values and rules, which win without !important.
import './reset.css'
import '@dajiaohuang/orbcraft/styles/tokens.css'
import '@dajiaohuang/orbcraft/styles/base.css'
import '@dajiaohuang/orbcraft/styles/components.css'
import '@dajiaohuang/orbcraft/styles/ui.css'
import '@dajiaohuang/orbcraft/styles/kit.css'
import '@dajiaohuang/orbcraft/styles/themes/dark-scientific.css'
import './index.css'
import App from './App'
import { I18nProvider } from './i18n'
import { registerSW } from 'virtual:pwa-register'
import { poll } from '@dajiaohuang/orbcraft/data/concurrency'
import { initializeNativeRuntime } from './platform/nativeRuntime'
import { frontendContract } from './platform/frontendContract'

document.documentElement.dataset.frontendTarget = frontendContract.target
document.documentElement.dataset.frontendEdition = frontendContract.edition
document.documentElement.dataset.contentScope = frontendContract.content.scope
document.documentElement.dataset.shellVersion = 'map-fullscreen-v2'
const shellEntry = new URL(window.location.href)
if (shellEntry.searchParams.has('__evo_ui')) {
  shellEntry.searchParams.delete('__evo_ui')
  if (shellEntry.pathname === '/evo/index.html') shellEntry.pathname = '/evo/'
  window.history.replaceState(window.history.state, '', shellEntry.pathname + shellEntry.search + shellEntry.hash)
}

if (import.meta.env.VITE_NATIVE_APP === 'true') {
  document.documentElement.dataset.offlineReady = 'true'
  void initializeNativeRuntime().catch((error) => {
    console.warn('Evo Atlas native runtime initialization failed.', error)
  })
} else {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      document.documentElement.dataset.updateAvailable = 'true'
      window.dispatchEvent(new Event('evo:update-available'))
      void updateSW(true)
    },
    onRegisteredSW(_url, registration) {
      // Check now, when the page becomes visible or comes back online, and hourly while visible.
      if (registration) poll(async () => { await registration.update() }, 60 * 60 * 1000, { whenVisible: true, refreshOn: [[window, 'online']] })
    },
    onOfflineReady() {
      document.documentElement.dataset.offlineReady = 'true'
      window.dispatchEvent(new Event('evo:offline-ready'))
    },
    onRegisterError(error) {
      console.warn('Evo Atlas service worker registration failed.', error)
    },
  })
  window.addEventListener('evo:apply-update', () => { void updateSW(true) })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
)
