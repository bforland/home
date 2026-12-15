import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import rawConfig from '../../landing.config.json'
import { Landing } from './Landing'
import { parseLandingConfig } from './landingConfig'
import '../styles/tokens.css'
import './landing.css'

const landingRoot = document.getElementById('landing-root')
if (!landingRoot) throw new Error('Landing root element is missing')

createRoot(landingRoot).render(
  <StrictMode>
    <Landing config={parseLandingConfig(rawConfig, { hidePlaceholders: import.meta.env.PROD })} />
  </StrictMode>,
)
