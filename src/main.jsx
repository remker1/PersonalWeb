/* Copyright (c) 2026 Sihan Liu / remker1. All rights reserved. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorReporter from './components/ErrorReporter.jsx'

// Record this page load for the visitor counter — best-effort, never blocks the app.
// Main site vs testers subdomain are counted separately by hostname.
try {
  const host = window.location.hostname
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(host)) {
    const site = host.split('.')[0] === 'testers' ? 'testers' : 'main'
    fetch('/api/visits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site }),
      keepalive: true,
    }).catch(() => {})
  }
} catch {
  /* ignore — the counter must never affect the page */
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorReporter>
      <App />
    </ErrorReporter>
  </StrictMode>,
)
