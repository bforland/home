import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { installPressFeedback } from './lib/press'
import './app.css'

const appRoot = document.getElementById('app-root')
if (!appRoot) throw new Error('App root element is missing')

// Scroll positions are put back by useScrollMemory once the routed screen has rendered.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
installPressFeedback()

createRoot(appRoot).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Installable app and offline shell. Production only, so dev never serves stale files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((registrationError: unknown) => console.warn('Service worker not registered', registrationError))
  })
}
