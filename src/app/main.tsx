import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { APP_KEY } from './env'
import './app.css'

// Untitled Serif (Scripture text) must come from the YouVersion Fonts API, never self-hosted.
// Injected at runtime so the key never lands in index.html.
if (APP_KEY) {
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `https://api.youversion.com/v1/fonts/1/stylesheet?app_key=${encodeURIComponent(APP_KEY)}`
  document.head.appendChild(link)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
