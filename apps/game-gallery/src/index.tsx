import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@degenerates/ui/tokens.css'
import './index.css'
import App from './App/index.js'
import { IconStyleProvider } from './components/icons/IconStyleContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <IconStyleProvider>
        <App />
      </IconStyleProvider>
    </BrowserRouter>
  </StrictMode>
)
