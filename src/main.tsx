import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/deals.css'
import './styles/deal.css'
import './styles/staff.css'
import './styles/forms.css'
import './styles/social.css'
import './styles/phone.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
