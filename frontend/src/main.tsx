import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are served by Forge itself: no extra connection at start and no request to Google.
// Inter with its optical-size axis (small text gets a sturdier cut), plus italics.
import '@fontsource-variable/inter/opsz.css'
import '@fontsource-variable/inter/opsz-italic.css'
import '@fontsource-variable/big-shoulders-display'
import './index.css'
import App from './App.tsx'
import { cleanupLegacyBrowserState } from './legacyAppCleanup.ts'
import { reloadOnMissingPage } from './lazyPage.ts'
import { forgetOnReturn } from './loading/fresh.ts'

void cleanupLegacyBrowserState()
reloadOnMissingPage()
forgetOnReturn()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
