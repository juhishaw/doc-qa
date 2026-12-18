import { useCallback, useEffect, useState } from 'react'
import type { SetupStatus } from '../../shared/types'
import Setup from './components/Setup'
import Workspace from './components/Workspace'

export default function App() {
  const [status, setStatus] = useState<SetupStatus | null>(null)

  const refresh = useCallback(async () => setStatus(await window.api.setupStatus()), [])
  useEffect(() => {
    void refresh()
  }, [refresh])

  if (!status) return <div className="center muted">Starting…</div>
  if (!status.ready) return <Setup status={status} onRefresh={refresh} />
  return <Workspace />
}
