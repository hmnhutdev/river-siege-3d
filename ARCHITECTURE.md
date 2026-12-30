# ARCHITECTURE RULES - RIVER SIEGE 3D

1. **Strict 3-Layer Separation:**
   - `src/engine/` MUST be pure TypeScript. NEVER import `three`, `react`, or DOM APIs inside `src/engine/`.
   - `src/renderer/` ONLY reads state from `GameEngine` to update Three.js meshes and forwards pointer/raycast events back to `GameEngine`.
   - `src/ui/` ONLY renders HUD via React and dispatches user actions (build, upgrade, speed, pause) to `GameEngine`.

2. **Event-Driven Hooks (For Future VFX/SFX):**
   - `GameEngine` must emit events via `EventBus` for: `TURRET_FIRE`, `SHIP_HIT`, `SHIP_DESTROYED`, `TRAP_TRIGGERED`, `CASTLE_DAMAGED`, `WAVE_STARTED`, `GAME_OVER`.

3. **Coordinate System:**
   - Map bounds: X in [-30, 30], Z in [-20, 20]. Y = 0 is water level.
   - Castle A (AI) is top-left; Castle B (Player) is bottom-right.

4. **Performance & Stability:**
   - Clamp simulation delta time `dt` to max `0.05` seconds.
   - Reuse geometries/materials in `GreyboxFactory` and pool projectiles.
