import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { soundManager } from './audio/SoundManager'
import { BUILD_ITEMS, CAMPAIGN_LEVELS, LEVELS, SHIPS } from './data'
import type { LevelDef } from './data/types'
import { GameEngine } from './engine/GameEngine'
import { SaveManager, type StorageLike } from './engine/SaveManager'
import { type GraphicsQuality, loadGraphicsQuality } from './renderer/SceneManager'
import BuildMenu from './ui/BuildMenu'
import CampaignMap from './ui/CampaignMap'
import CodexModal from './ui/CodexModal'
import GameCanvas, { type SceneControls } from './ui/GameCanvas'
import GameOverModal from './ui/GameOverModal'
import HUD from './ui/HUD'
import SaveModal from './ui/SaveModal'
import TurretInspector from './ui/TurretInspector'

interface PlaySession {
  runId: number
  level: LevelDef
  engine: GameEngine
}

function getBrowserStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export default function App() {
  const [saveManager] = useState(
    () => new SaveManager(getBrowserStorage(), CAMPAIGN_LEVELS.map((l) => l.id)),
  )
  const [session, setSession] = useState<PlaySession | null>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [codexOpen, setCodexOpen] = useState(false)
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() => loadGraphicsQuality())
  const [, bumpSaveVersion] = useReducer((n: number) => n + 1, 0)
  const nextRunId = useRef(1)
  const activeEngineRef = useRef<GameEngine | null>(null)
  const sceneControlsRef = useRef<SceneControls | null>(null)
  const pausedBeforeModalRef = useRef(false)

  // Gắn SaveManager & SoundManager vào engine hiện tại (an toàn với React StrictMode)
  useEffect(() => {
    if (!session) return
    const offSave = saveManager.attach(session.engine)
    const offAudio = soundManager.attach(session.engine)
    return () => {
      offSave()
      offAudio()
    }
  }, [session, saveManager])

  const openSaveModal = useCallback(() => {
    const engine = activeEngineRef.current
    if (engine && engine.getState().status === 'playing') {
      pausedBeforeModalRef.current = engine.getState().paused
      engine.setPaused(true)
    }
    setSaveOpen(true)
  }, [])

  const closeSaveModal = useCallback(() => {
    setSaveOpen(false)
    const engine = activeEngineRef.current
    if (engine && engine.getState().status === 'playing') {
      engine.setPaused(pausedBeforeModalRef.current)
    }
  }, [])

  const handleSceneReady = useCallback((controls: SceneControls | null) => {
    sceneControlsRef.current = controls
  }, [])

  const handleResetCamera = useCallback(() => {
    sceneControlsRef.current?.resetCamera()
  }, [])

  const handleToggleQuality = useCallback(() => {
    setGraphicsQuality((prev) => {
      const next: GraphicsQuality = prev === 'high' ? 'low' : 'high'
      sceneControlsRef.current?.setQuality(next)
      return next
    })
  }, [])

  const startLevel = useCallback(
    (levelId: string) => {
      const level = LEVELS[levelId]
      if (!level || !saveManager.isUnlocked(level.id)) return
      // Dừng & giải phóng triệt để GameEngine cũ trước khi khởi tạo màn mới
      activeEngineRef.current?.dispose()
      const engine = new GameEngine(level, SHIPS, BUILD_ITEMS)
      activeEngineRef.current = engine
      setSession({ runId: nextRunId.current++, level, engine })
    },
    [saveManager],
  )

  const returnToMap = useCallback(() => {
    activeEngineRef.current?.dispose()
    activeEngineRef.current = null
    setSession(null)
  }, [])

  const currentIndex = session ? CAMPAIGN_LEVELS.findIndex((l) => l.id === session.level.id) : -1
  const nextLevel =
    currentIndex >= 0 && currentIndex + 1 < CAMPAIGN_LEVELS.length
      ? CAMPAIGN_LEVELS[currentIndex + 1]
      : null

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {session ? (
        <>
          {/* key={session.runId} bảo đảm GameCanvas unmount -> SceneManager.dispose() sạch bộ nhớ mỗi lần đổi ải/chơi lại */}
          <GameCanvas key={session.runId} engine={session.engine} onSceneReady={handleSceneReady} />
          <HUD
            engine={session.engine}
            saveManager={saveManager}
            soundManager={soundManager}
            graphicsQuality={graphicsQuality}
            disabledHotkeys={saveOpen || codexOpen}
            onOpenSave={openSaveModal}
            onReturnToMap={returnToMap}
            onResetCamera={handleResetCamera}
            onToggleQuality={handleToggleQuality}
          />
          <TurretInspector engine={session.engine} />
          <BuildMenu engine={session.engine} disabledHotkeys={saveOpen || codexOpen} />
          <GameOverModal
            engine={session.engine}
            saveManager={saveManager}
            hasNextLevel={nextLevel !== null}
            onNextLevel={() => nextLevel && startLevel(nextLevel.id)}
            onReplay={() => startLevel(session.level.id)}
            onReturnToMap={returnToMap}
            onOpenSave={openSaveModal}
          />
        </>
      ) : (
        <CampaignMap
          saveManager={saveManager}
          soundManager={soundManager}
          onSelectLevel={startLevel}
          onOpenSave={openSaveModal}
          onOpenCodex={() => setCodexOpen(true)}
        />
      )}

      {saveOpen && (
        <SaveModal
          saveManager={saveManager}
          onClose={closeSaveModal}
          onSaveChanged={bumpSaveVersion}
        />
      )}

      {codexOpen && <CodexModal onClose={() => setCodexOpen(false)} />}
    </div>
  )
}
