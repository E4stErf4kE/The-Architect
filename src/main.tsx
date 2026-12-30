import { createRoot } from 'react-dom/client'
import './style.css'
import { App } from './App'
import { watchProjects } from './features/history/projects'

const stopWatching = watchProjects()
import.meta.hot?.dispose(stopWatching)
createRoot(document.getElementById('root')!).render(<App/>)
