import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { Landing } from './pages/Landing'
import { PrintPreview } from './pages/PrintPreview'
import { resetBank } from './data/bank'
import './styles.css'
import './landing.css'
import './stage.css'

/** "#/app" is the app; anything else is the landing page. */
function Root() {
  const read = () => (window.location.hash.startsWith('#/app') ? 'app' : 'landing')
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => { setRoute(read()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  useEffect(() => { document.title = route === 'app' ? 'BoloPaper: make a test by talking' : 'BoloPaper' }, [route])
  // Each page starts from the built-in bank: a pack loaded for another subject does not leak across pages.
  useMemo(() => resetBank(), [route])
  const m = window.location.hash.match(/^#\/print-preview\/(\w+)/)
  if (import.meta.env.DEV && m) return <PrintPreview doc={m[1]} />
  return route === 'app' ? <App /> : <Landing />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
