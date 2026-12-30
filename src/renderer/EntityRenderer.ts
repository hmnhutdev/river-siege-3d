// [LỚP 3A: RENDER] - Đồng bộ thực thể động lên mô hình 3D Steampunk (Object Pooling),
// hoạt ảnh idle/giật nòng/chìm tàu và kết nối trực tiếp vào VFXManager & CameraShake.
import * as THREE from 'three'
import type { ArtilleryKind, BuildItemDef, GameState, ShipDef } from '../data/types'
import type { GameEngine } from '../engine/GameEngine'
import { ModelFactory } from './ModelFactory'
import type { VFXManager } from './VFXManager'

/** Thời gian thuyền nháy trắng emissive khi trúng đạn (80ms). */
const FLASH_DURATION = 0.08
/** Thời gian thân tàu nghiêng chìm dần trước khi trả về pool. */
const SINK_DURATION = 0.8

interface ActiveEntity {
  key: string
  object: THREE.Group
}

interface SinkingShip {
  key: string
  object: THREE.Group
  age: number
  rollDir: number
}

/** Tập mesh được đồng bộ theo uid, có pool theo `key` (loại thực thể). */
class EntityGroup {
  private readonly active = new Map<number, ActiveEntity>()
  private readonly pool = new Map<string, THREE.Group[]>()
  private readonly seen = new Set<number>()
  private readonly parent: THREE.Group
  private readonly create: (key: string) => THREE.Group | null
  private readonly onRelease?: (object: THREE.Group) => void

  constructor(
    parent: THREE.Group,
    create: (key: string) => THREE.Group | null,
    onRelease?: (object: THREE.Group) => void,
  ) {
    this.parent = parent
    this.create = create
    this.onRelease = onRelease
  }

  get(uid: number): THREE.Group | undefined {
    return this.active.get(uid)?.object
  }

  /** Tách một mesh ra khỏi `active` (ví dụ chuyển sang trạng thái chìm tàu 0.8s). */
  detach(uid: number): ActiveEntity | null {
    const entity = this.active.get(uid)
    if (!entity) return null
    this.active.delete(uid)
    return entity
  }

  /** Trả thủ công một mesh (sau khi chìm xong) về pool. */
  returnToPool(key: string, object: THREE.Group): void {
    object.visible = false
    this.onRelease?.(object)
    let list = this.pool.get(key)
    if (!list) {
      list = []
      this.pool.set(key, list)
    }
    list.push(object)
  }

  begin(): void {
    this.seen.clear()
  }

  acquire(uid: number, key: string): THREE.Group | null {
    this.seen.add(uid)
    let entity = this.active.get(uid)
    if (entity && entity.key !== key) {
      this.returnToPool(entity.key, entity.object)
      this.active.delete(uid)
      entity = undefined
    }
    if (!entity) {
      const object = this.take(key)
      if (!object) return null
      entity = { key, object }
      this.active.set(uid, entity)
    }
    return entity.object
  }

  /** Trả về pool các mesh không còn xuất hiện trong state. */
  end(): void {
    for (const [uid, entity] of this.active) {
      if (this.seen.has(uid)) continue
      this.returnToPool(entity.key, entity.object)
      this.active.delete(uid)
    }
  }

  private take(key: string): THREE.Group | null {
    const pooled = this.pool.get(key)?.pop()
    if (pooled) {
      pooled.visible = true
      return pooled
    }
    const object = this.create(key)
    if (object) this.parent.add(object)
    return object
  }
}

export class EntityRenderer {
  readonly root = new THREE.Group()

  private readonly ships: EntityGroup
  private readonly turrets: EntityGroup
  private readonly traps: EntityGroup
  private readonly projectiles: EntityGroup
  private readonly fireShips: EntityGroup
  private readonly artilleryShells: EntityGroup
  private readonly sinkingShips: SinkingShip[] = []

  private readonly flashMaterial: THREE.Material
  private readonly shipDefs: Record<string, ShipDef>
  private readonly itemDefs: Record<string, BuildItemDef>
  private readonly vfx: VFXManager
  private readonly triggerShake: (intensity: number, duration: number) => void
  private readonly unsubscribers: Array<() => void> = []

  private elapsed = 0
  private wakeTimer = 0
  private smokeTimer = 0
  private trailTimer = 0
  private readonly tmpVec = new THREE.Vector3()
  private readonly tmpQuat = new THREE.Quaternion()

  constructor(
    factory: ModelFactory,
    engine: GameEngine,
    vfx: VFXManager,
    triggerShake: (intensity: number, duration: number) => void,
  ) {
    this.root.name = 'entities'
    this.shipDefs = engine.shipDefs
    this.itemDefs = engine.itemDefs
    this.vfx = vfx
    this.triggerShake = triggerShake
    this.flashMaterial = factory.getFlashMaterial()

    this.ships = new EntityGroup(
      this.root,
      (key) => {
        const def = this.shipDefs[key]
        return def ? factory.createShip(def) : null
      },
      (obj) => {
        this.setFlash(obj, false)
        obj.rotation.set(0, 0, 0)
        obj.scale.setScalar(1)
        const hpBar = obj.userData.hpBarGroup as THREE.Object3D | undefined
        if (hpBar) hpBar.visible = false
        const slowRing = obj.userData.slowRing as THREE.Object3D | undefined
        if (slowRing) slowRing.visible = false
      },
    )

    this.turrets = new EntityGroup(
      this.root,
      (key) => {
        const def = this.itemDefs[key]
        return def && def.placement === 'land' ? factory.createTurret(def) : null
      },
      (obj) => {
        obj.scale.setScalar(1)
        obj.userData.recoil = 0
        const barrel = obj.userData.barrel as THREE.Object3D | undefined
        const baseZ = (obj.userData.barrelBaseZ as number | undefined) ?? 0
        if (barrel) barrel.position.z = baseZ
        const tier2 = obj.userData.tier2 as THREE.Object3D | undefined
        const tier3 = obj.userData.tier3 as THREE.Object3D | undefined
        if (tier2) tier2.visible = false
        if (tier3) tier3.visible = false
      },
    )

    this.traps = new EntityGroup(this.root, (key) => {
      const def = this.itemDefs[key]
      return def && def.placement === 'water' ? factory.createTrap(def) : null
    })
    this.projectiles = new EntityGroup(this.root, (key) => {
      const def = this.itemDefs[key]
      return def && def.placement === 'land' ? factory.createProjectile(def) : null
    })
    this.fireShips = new EntityGroup(this.root, () => factory.createFireShip())
    this.artilleryShells = new EntityGroup(this.root, (key) =>
      factory.createArtilleryShell(key as ArtilleryKind),
    )

    // Đăng ký Event Hooks thuần TypeScript từ GameEngine
    this.unsubscribers.push(
      engine.registerHooks({
        onTurretFire: (turret, targetPos, chainTargets) => {
          const obj = this.turrets.get(turret.uid)
          if (obj) {
            obj.userData.recoil = 1.0
            const head = obj.userData.turretHead as THREE.Object3D | undefined
            const muzzleLocal = obj.userData.muzzleLocalPos as THREE.Vector3 | undefined
            if (head && muzzleLocal) {
              this.tmpVec.copy(muzzleLocal)
              head.localToWorld(this.tmpVec)
              const muzzleWorld: [number, number, number] = [this.tmpVec.x, this.tmpVec.y, this.tmpVec.z]
              if (turret.defId === 'tesla_tower') {
                this.vfx.spawnLightning(muzzleWorld, targetPos, chainTargets)
              } else if (turret.defId === 'railgun') {
                this.vfx.spawnMuzzleFlash(muzzleWorld, turret.yaw, 0xfb923c)
                this.vfx.spawnRailgunBeam(muzzleWorld, targetPos)
                this.triggerShake(0.22, 0.14)
              } else {
                this.vfx.spawnMuzzleFlash(muzzleWorld, turret.yaw, 0xfef08a)
              }
            }
          }
        },
        onShipHit: (ship, damage, isCrit) => {
          const obj = this.ships.get(ship.uid)
          if (obj) {
            obj.userData.flash = FLASH_DURATION
            this.setFlash(obj, true)
          }
          if (isCrit) {
            this.vfx.spawnFloatingText([ship.x, ship.y + 0.8, ship.z], `-${Math.round(damage)}`, '#f87171', 0.95)
          }
        },
        onShipDestroyed: (ship, rewardGold) => {
          const def = this.shipDefs[ship.typeId]
          const isBoss = ship.typeId === 'super_dreadnought'
          const radius = def ? Math.max(2.0, def.scale[2] * 0.85) : 2.2
          this.vfx.spawnExplosion([ship.x, ship.y, ship.z], radius, isBoss ? '#ef4444' : '#f97316', true)
          if (rewardGold > 0) {
            this.vfx.spawnFloatingText([ship.x, ship.y + 0.6, ship.z], `+${rewardGold} Vàng`, '#facc15', isBoss ? 1.35 : 0.95)
          }
          if (isBoss) this.triggerShake(1.15, 0.6)

          // Chuyển thân tàu sang hoạt ảnh nghiêng chìm 0.8s trước khi trả về pool
          const detached = this.ships.detach(ship.uid)
          if (detached) {
            this.setFlash(detached.object, false)
            const hpBar = detached.object.userData.hpBarGroup as THREE.Object3D | undefined
            if (hpBar) hpBar.visible = false
            const slowRing = detached.object.userData.slowRing as THREE.Object3D | undefined
            if (slowRing) slowRing.visible = false
            this.sinkingShips.push({
              key: detached.key,
              object: detached.object,
              age: 0,
              rollDir: Math.random() < 0.5 ? 1 : -1,
            })
          }
        },
        onCastleHit: (castle, damage, pos) => {
          if (damage >= 150) {
            this.vfx.spawnFloatingText(pos, `-${Math.round(damage)}`, castle === 'A' ? '#fb923c' : '#ef4444', 1.15)
          }
          if (castle === 'B' && damage >= 1000) {
            this.triggerShake(0.45, 0.25)
          }
        },
        onTrapTriggered: (trap, pos) => {
          const def = this.itemDefs[trap.defId]
          if (!def) return
          const consumable = def.placement === 'water' && def.consumable
          const radius = consumable ? Math.max(def.aoeRadius ?? 0, def.range) : def.range * 0.65
          this.vfx.spawnExplosion(pos, radius, consumable ? '#f97316' : '#38bdf8', true)
          if (consumable) this.triggerShake(0.4, 0.22)
        },
        onTurretChanged: (action, pos) => {
          this.vfx.spawnBuildBurst(pos, action)
        },
      }),
      engine.events.on('TRAP_TRIGGERED', (e) => {
        const def = this.itemDefs[e.trapDefId]
        if (!def || def.placement !== 'water') return
        if (e.targetPos && e.trapDefId === 'harpoon_station') {
          this.vfx.spawnTether(
            [e.position[0], e.position[1] + 1.05, e.position[2]],
            e.targetPos,
            '#fbbf24',
            0.28,
            0.055,
          )
          this.vfx.spawnExplosion(e.targetPos, 1.5, '#f59e0b', true)
        } else if (e.targetPos && e.trapDefId === 'torpedo_launcher') {
          this.vfx.spawnTether(
            [e.position[0], 0.16, e.position[2]],
            [e.targetPos[0], 0.16, e.targetPos[2]],
            '#2dd4bf',
            0.36,
            0.12,
          )
          this.vfx.spawnExplosion(e.targetPos, 2.8, '#2dd4bf', true)
        }
      }),
      engine.events.on('CASTLE_DAMAGED', (e) => {
        if (e.hp <= 0) {
          this.vfx.spawnExplosion(e.position, 5.5, e.castle === 'A' ? '#f97316' : '#ef4444', false)
          this.vfx.spawnExplosion([e.position[0] + 1.8, e.position[1] + 1.2, e.position[2] - 1.5], 4.2, '#facc15', false)
          this.triggerShake(1.3, 0.7)
        }
      }),
      engine.events.on('FIRE_SHIP_EXPLODED', (e) => {
        this.vfx.spawnExplosion(e.position, e.radius, e.hitCastleA ? '#ef4444' : '#f97316', !e.hitCastleA)
        this.triggerShake(e.hitCastleA ? 0.95 : 0.65, 0.4)
      }),
      engine.events.on('ARTILLERY_IMPACT', (e) => {
        const radius = e.kind === 'upstream_strike' ? 4.4 : 3.2
        this.vfx.spawnExplosion(e.position, radius, e.kind === 'upstream_strike' ? '#facc15' : '#fb923c', false)
        this.triggerShake(e.kind === 'upstream_strike' ? 0.75 : 0.45, 0.35)
      }),
    )
  }

  /** Gọi mỗi frame; CHỈ đọc state, không sửa. `dt` = 0 khi đang tạm dừng để đóng băng hoạt ảnh mượt mà. */
  sync(state: Readonly<GameState>, dt: number, cameraQuaternion?: THREE.Quaternion): void {
    this.elapsed += dt
    this.wakeTimer += dt
    this.smokeTimer += dt
    this.trailTimer += dt

    const emitWake = this.wakeTimer >= 0.16 && !state.paused && dt > 0
    if (emitWake) this.wakeTimer = 0
    const emitSmoke = this.smokeTimer >= 0.22 && !state.paused && dt > 0
    if (emitSmoke) this.smokeTimer = 0
    const emitTrail = this.trailTimer >= 0.05 && !state.paused && dt > 0
    if (emitTrail) this.trailTimer = 0

    // --- 1. Thuyền địch (bồng bềnh sóng, quay bánh guồng/mái chèo, thanh máu 3D, làm chậm, vệt nước, khói) ---
    this.ships.begin()
    for (const ship of state.ships) {
      const obj = this.ships.acquire(ship.uid, ship.typeId)
      if (!obj) continue

      const bobY = Math.sin(this.elapsed * 3.4 + ship.uid * 1.3) * 0.075
      const roll = Math.sin(this.elapsed * 2.5 + ship.uid * 1.9) * 0.06
      obj.position.set(ship.x, ship.y + bobY, ship.z)
      obj.rotation.set(0, ship.yaw, roll)

      // Thanh máu 3D (hiện khi mất máu hoặc là Boss) luôn hướng về camera
      const hpBarGroup = obj.userData.hpBarGroup as THREE.Object3D | undefined
      const hpFill = obj.userData.hpFill as THREE.Mesh | undefined
      const hpFillMat = obj.userData.hpFillMat as THREE.MeshBasicMaterial | undefined
      const hpBarWidth = (obj.userData.hpBarWidth as number | undefined) ?? 1.25
      if (hpBarGroup && hpFill && hpFillMat) {
        const ratio = ship.maxHp > 0 ? Math.max(0, Math.min(1, ship.hp / ship.maxHp)) : 0
        const showBar = ratio < 0.999 || ship.typeId === 'super_dreadnought'
        hpBarGroup.visible = showBar
        if (showBar) {
          hpFill.scale.x = Math.max(0.01, hpBarWidth * ratio)
          hpFillMat.color.set(ratio > 0.55 ? '#22c55e' : ratio > 0.25 ? '#f59e0b' : '#ef4444')
          if (cameraQuaternion) {
            this.tmpQuat.copy(obj.quaternion).invert().multiply(cameraQuaternion)
            hpBarGroup.quaternion.copy(this.tmpQuat)
          }
        }
      }

      // Vòng xanh băng báo hiệu thuyền đang bị làm chậm
      const slowRing = obj.userData.slowRing as THREE.Object3D | undefined
      if (slowRing) {
        slowRing.visible = ship.slowTimer > 0 && ship.slowFactor > 0
        if (slowRing.visible) {
          slowRing.rotation.y += dt * 1.8
        }
      }

      // Bánh guồng tàu hơi nước quay theo tốc độ di chuyển
      const paddles = obj.userData.paddles as THREE.Object3D[] | undefined
      if (paddles && !state.paused) {
        const spin = ship.baseSpeed * (1 - ship.slowFactor) * dt * 2.6
        for (const w of paddles) w.rotation.x += spin
      }
      // Mái chèo xuồng trinh sát
      const oars = obj.userData.oars as THREE.Object3D[] | undefined
      if (oars && !state.paused) {
        const stroke = Math.sin(this.elapsed * 7.5 + ship.uid) * 0.45
        for (const o of oars) o.rotation.y = stroke
      }

      // Chớp trắng 80ms khi trúng đạn
      const flash = obj.userData.flash as number | undefined
      if (flash !== undefined && flash > 0) {
        const left = flash - dt
        obj.userData.flash = Math.max(0, left)
        if (left <= 0) this.setFlash(obj, false)
      }

      // Vệt bọt nước sau đuôi thuyền
      if (emitWake) {
        const def = this.shipDefs[ship.typeId]
        const halfLen = def ? def.scale[2] * 0.45 : 0.9
        const wx = ship.x - Math.sin(ship.yaw) * halfLen
        const wz = ship.z - Math.cos(ship.yaw) * halfLen
        this.vfx.spawnWaterWake(wx, wz, ship.yaw, def ? def.scale[0] : 1.0)
      }

      // Khói bay từ ống khói tàu hơi nước / thiết giáp hạm / Boss + khói lửa khi tàu dưới 40% HP
      if (emitSmoke) {
        const chimneys = obj.userData.smokeLocalPositions as Array<[number, number, number]> | undefined
        if (chimneys && chimneys.length > 0) {
          const sinY = Math.sin(ship.yaw)
          const cosY = Math.cos(ship.yaw)
          for (const [lx, ly, lz] of chimneys) {
            const wx = ship.x + lx * cosY + lz * sinY
            const wz = ship.z - lx * sinY + lz * cosY
            this.vfx.spawnSmokePuff([wx, ship.y + ly, wz], ship.typeId === 'super_dreadnought' ? 0.5 : 0.32, 0xcbd5e1)
          }
        }
        if (ship.maxHp > 0 && ship.hp / ship.maxHp < 0.4) {
          this.vfx.spawnDamageFire([ship.x, ship.y + 0.7, ship.z], true)
        }
      }
    }
    this.ships.end()

    // --- 2. Thân tàu đang nghiêng chìm dần 0.8s ---
    for (let i = this.sinkingShips.length - 1; i >= 0; i--) {
      const s = this.sinkingShips[i]
      s.age += dt
      const k = s.age / SINK_DURATION
      if (k >= 1) {
        this.ships.returnToPool(s.key, s.object)
        this.sinkingShips.splice(i, 1)
        continue
      }
      s.object.position.y -= dt * 2.2
      s.object.rotation.z += dt * 1.15 * s.rollDir
      s.object.rotation.x += dt * 0.55
    }

    // --- 3. Ụ súng (base cố định, turretHead xoay, barrel giật lùi, cấp 1-2-3, orb/radar idle) ---
    this.turrets.begin()
    for (const turret of state.turrets) {
      const obj = this.turrets.acquire(turret.uid, turret.defId)
      if (!obj) continue
      obj.position.set(turret.position[0], turret.position[1], turret.position[2])
      obj.scale.setScalar(1 + (turret.level - 1) * 0.1)

      const head = obj.userData.turretHead as THREE.Object3D | undefined
      if (head) head.rotation.y = turret.yaw

      // Animation giật nòng khi bắn rồi hồi về mượt
      const recoil = (obj.userData.recoil as number | undefined) ?? 0
      const barrel = obj.userData.barrel as THREE.Object3D | undefined
      const baseZ = (obj.userData.barrelBaseZ as number | undefined) ?? 0
      if (recoil > 0) {
        const nextRecoil = Math.max(0, recoil - dt * 5.8)
        obj.userData.recoil = nextRecoil
        if (barrel) barrel.position.z = baseZ - nextRecoil * 0.34
      } else if (barrel) {
        barrel.position.z = baseZ
      }

      // Chi tiết cấp 2 & cấp 3
      const tier2 = obj.userData.tier2 as THREE.Object3D | undefined
      const tier3 = obj.userData.tier3 as THREE.Object3D | undefined
      if (tier2) tier2.visible = turret.level >= 2
      if (tier3) tier3.visible = turret.level >= 3

      // Idle: Quả cầu Ụ Lôi Điện xoay/nhấp nháy & Radar Ụ Tên Lửa quay
      const orb = obj.userData.orb as THREE.Object3D | undefined
      if (orb) {
        orb.rotation.y += dt * 2.4
        orb.rotation.x += dt * 1.3
        const pulse = 1 + Math.sin(this.elapsed * 6.5 + turret.uid) * 0.12
        orb.scale.setScalar(pulse)
      }
      const radar = obj.userData.radar as THREE.Object3D | undefined
      if (radar) radar.rotation.y += dt * 2.2
    }
    this.turrets.end()

    // --- 4. Bẫy sông (đèn mìn nhấp nháy & bồng bềnh nhẹ) ---
    this.traps.begin()
    for (const trap of state.traps) {
      const obj = this.traps.acquire(trap.uid, trap.defId)
      if (!obj) continue
      const bob = trap.defId === 'naval_mine' ? Math.sin(this.elapsed * 3.8 + trap.uid) * 0.07 : 0
      obj.position.set(trap.position[0], trap.position[1] + bob, trap.position[2])
      const blinkMesh = obj.userData.blinkMesh as THREE.Mesh | undefined
      if (blinkMesh) {
        const mat = blinkMesh.material as THREE.MeshStandardMaterial
        mat.emissiveIntensity = Math.sin(this.elapsed * 8 + trap.uid) > 0 ? 3.2 : 0.35
      }
    }
    this.traps.end()

    // --- 5. Đạn ụ súng (+ vệt khói cho tên lửa và pháo cối) ---
    this.projectiles.begin()
    for (const p of state.projectiles) {
      if (!p.active) continue
      const obj = this.projectiles.acquire(p.uid, p.turretDefId)
      if (!obj) continue
      obj.position.set(p.position[0], p.position[1], p.position[2])
      obj.lookAt(p.targetPos[0], p.targetPos[1], p.targetPos[2])
      if (emitTrail && (p.turretDefId === 'rocket_turret' || p.turretDefId === 'mortar')) {
        this.vfx.spawnSmokePuff(p.position, 0.24, 0xdbeafe)
      }
    }
    this.projectiles.end()

    // --- 6. Tàu Cảm Tử chạy ngược dòng ---
    this.fireShips.begin()
    for (const fs of state.fireShips) {
      const obj = this.fireShips.acquire(fs.uid, 'fire_ship')
      if (!obj) continue
      const bobY = Math.sin(this.elapsed * 5.2 + fs.uid) * 0.08
      obj.position.set(fs.x, fs.y + bobY, fs.z)
      obj.rotation.set(0, fs.yaw, Math.sin(this.elapsed * 4.5 + fs.uid) * 0.08)
      const glow = obj.userData.glowMesh as THREE.Object3D | undefined
      if (glow) glow.scale.setScalar(0.9 + Math.sin(this.elapsed * 16) * 0.2)
      if (emitWake) {
        this.vfx.spawnWaterWake(fs.x - Math.sin(fs.yaw) * 0.9, fs.z - Math.cos(fs.yaw) * 0.9, fs.yaw, 1.1)
      }
      if (emitTrail) {
        this.vfx.spawnSmokePuff([fs.x, fs.y + 1.0, fs.z], 0.28, 0xfb923c)
      }
    }
    this.fireShips.end()

    // --- 7. Đạn pháo kích bay vòng cung parabol ---
    this.artilleryShells.begin()
    for (const sh of state.artilleryShells) {
      if (!sh.active || sh.delay > 0) continue
      const obj = this.artilleryShells.acquire(sh.uid, sh.kind)
      if (!obj) continue
      obj.position.set(sh.position[0], sh.position[1], sh.position[2])
      if (emitTrail) {
        this.vfx.spawnSmokePuff(sh.position, 0.34, 0xfde68a)
      }
    }
    this.artilleryShells.end()
  }

  dispose(): void {
    for (const off of this.unsubscribers) off()
    this.unsubscribers.length = 0
    for (const s of this.sinkingShips) {
      this.ships.returnToPool(s.key, s.object)
    }
    this.sinkingShips.length = 0
  }

  /** Đổi vật liệu của mọi mesh con sang trắng phát sáng (on) hoặc khôi phục vật liệu gốc (off). */
  private setFlash(obj: THREE.Object3D, on: boolean): void {
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || child.userData.noFlash) return
      if (on) {
        if (!child.userData.originalMaterial) child.userData.originalMaterial = child.material
        child.material = this.flashMaterial
      } else if (child.userData.originalMaterial) {
        child.material = child.userData.originalMaterial as THREE.Material
        child.userData.originalMaterial = undefined
      }
    })
    if (!on) obj.userData.flash = 0
  }
}
