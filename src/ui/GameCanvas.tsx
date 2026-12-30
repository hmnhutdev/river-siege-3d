// Cầu nối React <-> Three.js: gắn SceneManager vào một <div> và chuyển tiếp điều khiển Camera & Chất lượng đồ họa.
import { useEffect, useRef } from 'react'
import type { GameEngine } from '../engine/GameEngine'
import { type GraphicsQuality, SceneManager } from '../renderer/SceneManager'

export interface SceneControls {
  resetCamera: () => void
  setQuality: (q: GraphicsQuality) => void
}

export default function GameCanvas({
  engine,
  onSceneReady,
}: {
  engine: GameEngine
  onSceneReady?: (controls: SceneControls | null) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const scene = new SceneManager(container, engine)
    onSceneReady?.({
      resetCamera: () => scene.resetCamera(),
      setQuality: (q) => scene.setQuality(q),
    })
    return () => {
      onSceneReady?.(null)
      scene.dispose()
    }
  }, [engine, onSceneReady])

  return <div ref={containerRef} className="absolute inset-0" />
}
