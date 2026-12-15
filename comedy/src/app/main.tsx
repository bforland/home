import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import '../styles/tokens.css'
import './app.css'

const appRoot = document.getElementById('app-root')
if (!appRoot) throw new Error('App root element is missing')

createRoot(appRoot).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
