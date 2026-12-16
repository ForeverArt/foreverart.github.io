import { useEffect } from 'react'
import SpinTrackerApp from '@spin/App'

export default function SpinTrackerPage() {
  useEffect(() => {
    const title = document.title
    document.title = 'Spin Tracker · 直立旋转训练'
    return () => { document.title = title }
  }, [])
  return <SpinTrackerApp/>
}
