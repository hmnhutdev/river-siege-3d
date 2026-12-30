// Hook UI: buộc React render lại theo chu kỳ để đọc GameState mới từ GameEngine.
// (Engine không biết gì về React — đây chỉ là cầu nối đọc state.)
import { useEffect, useReducer } from 'react'

export function useEngineTick(intervalMs = 80): void {
  const [, force] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const id = window.setInterval(force, intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
}
