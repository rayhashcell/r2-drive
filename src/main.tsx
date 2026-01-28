import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { EncryptionSessionProvider } from './contexts/EncryptionSessionContext'
import { AutoSaveProvider } from './contexts/AutoSaveContext'
import { TooltipProvider } from './components/ui/tooltip'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <AutoSaveProvider>
        <EncryptionSessionProvider>
          <App />
        </EncryptionSessionProvider>
      </AutoSaveProvider>
    </TooltipProvider>
  </StrictMode>,
)
