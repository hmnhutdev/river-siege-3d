import { expect, test, type Page } from '@playwright/test'

async function attachErrorCollector(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`)
  })
  return errors
}

async function waitForEngineReady(page: Page): Promise<void> {
  await page.waitForFunction(() => Boolean(window.__RIVER_SIEGE_DEBUG__), null, { timeout: 15_000 })
}

async function clickSlot3D(page: Page, slotId: string): Promise<void> {
  const pos = await page.evaluate((id) => window.__RIVER_SIEGE_DEBUG__?.getSlotScreenPos(id) ?? null, slotId)
  expect(pos, `Expected 3D screen position for ${slotId}`).not.toBeNull()
  await page.mouse.click(pos!.x, pos!.y)
}

function encodeAllUnlockedSave(): string {
  const data = {
    version: 2,
    highestUnlockedLevel: 5,
    levelStars: { 'level-01': 3, 'level-02': 2, 'level-03': 3, 'level-04': 2 },
    unlockedLevels: ['level-01', 'level-02', 'level-03', 'level-04', 'level-05'],
    levels: {
      'level-01': { bestScore: 3200, bestTime: 75, wins: 2, plays: 2 },
      'level-02': { bestScore: 4100, bestTime: 90, wins: 1, plays: 2 },
    },
  }
  return Buffer.from(JSON.stringify(data), 'utf-8').toString('base64')
}

test.describe('River Siege 3D — Full E2E Test Suite', () => {
  test('1. Campaign Map, Level Locks & Save/Restore Base64 persistence', async ({ page }) => {
    const errors = await attachErrorCollector(page)
    await page.goto('/')

    await expect(page.getByRole('heading', { name: 'RIVER SIEGE 3D' })).toBeVisible()
    await expect(page.getByText('0 / 15')).toBeVisible()
    await expect(page.getByText('Ải 1 / 5')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Vào trận' })).toHaveCount(1)
    await expect(page.getByText('Thắng Ải 1 để mở')).toBeVisible()
    await expect(page.getByText('BOSS Siêu Hạm', { exact: true })).toBeVisible()

    // Mở hộp thoại Sao lưu / Khôi phục
    await page.getByRole('button', { name: /Sao lưu \/ Khôi phục/i }).click()
    const modal = page.getByTestId('save-modal')
    await expect(modal).toBeVisible()

    // Kiểm tra mã export khác rỗng
    const exportedCode = await modal.locator('textarea').inputValue()
    expect(exportedCode.length).toBeGreaterThan(20)

    // Thử nhập chuỗi Base64 sai -> báo lỗi rõ ràng
    const importInput = modal.locator('input[type="text"]')
    await importInput.fill('!!!invalid-base64!!!')
    await modal.getByRole('button', { name: 'Nhập mã' }).click()
    await expect(modal.getByText('Chuỗi không đúng định dạng Base64.')).toBeVisible()

    // Nhập mã Base64 hợp lệ mở khóa đủ 5 ải
    await importInput.fill(encodeAllUnlockedSave())
    await modal.getByRole('button', { name: 'Nhập mã' }).click()
    await expect(modal.getByText('Khôi phục tiến trình thành công!')).toBeVisible()

    // Đóng bằng phím Escape
    await page.keyboard.press('Escape')
    await expect(modal).toBeHidden()

    // Xác minh Campaign Map đã cập nhật 10/15 sao và mở khóa đủ 5 ải
    await expect(page.getByText('10 / 15')).toBeVisible()
    await expect(page.getByText('Ải 5 / 5')).toBeVisible()

    // Reload trang để chắc chắn localStorage đã lưu bền vững
    await page.reload()
    await expect(page.getByText('10 / 15')).toBeVisible()
    await expect(page.getByText('Ải 5 / 5')).toBeVisible()

    expect(errors).toEqual([])
  })

  test('2. Level 1 HUD, Pause/Resume [Space], Speed [F], Next Wave Preview & Early Call [E]', async ({ page }) => {
    const errors = await attachErrorCollector(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Vào trận' }).first().click()
    await waitForEngineReady(page)

    // Canvas WebGL hiển thị đúng kích thước
    const canvas = page.locator('canvas')
    await expect(canvas).toBeVisible()
    const box = await canvas.boundingBox()
    expect(box?.width).toBeGreaterThan(800)
    expect(box?.height).toBeGreaterThan(500)

    // HUD cơ bản & xem trước đợt thuyền 1
    await expect(page.getByTestId('castle-a-hp')).toContainText('5000 / 5000')
    await expect(page.getByTestId('castle-b-hp')).toContainText('10000 / 10000')
    await expect(page.getByTestId('next-wave-preview')).toContainText('Đợt 1:')
    await expect(page.getByTestId('next-wave-preview')).toContainText('5×')

    // Kiểm tra Pause [Space] đóng băng thời gian mô phỏng
    await page.keyboard.press('Space')
    await expect(page.getByTestId('pause-banner')).toBeVisible()
    const t1 = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().time)
    await page.waitForTimeout(250)
    const t2 = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().time)
    expect(t2).toBe(t1)

    // Tiếp tục [Space]
    await page.keyboard.press('Space')
    await expect(page.getByTestId('pause-banner')).toBeHidden()

    // Chuyển tốc độ 1x -> 2x bằng phím [F]
    await expect(page.getByTestId('speed-btn')).toContainText('1x')
    await page.keyboard.press('f')
    await expect(page.getByTestId('speed-btn')).toContainText('2x')
    await page.keyboard.press('f')
    await expect(page.getByTestId('speed-btn')).toContainText('1x')

    // Gọi đợt sớm bằng phím [E] -> nhận thưởng vàng & Wave 1 bắt đầu ngay
    const goldBefore = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().gold)
    await page.keyboard.press('e')
    await expect(page.getByTestId('wave-counter')).toContainText('1/4')
    const goldAfter = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().gold)
    expect(goldAfter).toBeGreaterThan(goldBefore + 10)
    await expect(page.getByTestId('next-wave-preview')).toContainText('Đợt 2:')

    expect(errors).toEqual([])
  })

  test('3. Land Turret: 3D Raycast Select, Build [1], Target Priority, Upgrade Lv1→Lv3 & Sell 70%', async ({
    page,
  }) => {
    const errors = await attachErrorCollector(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Vào trận' }).first().click()
    await waitForEngineReady(page)

    // Tạm dừng để kiểm soát vàng & thao tác chính xác
    await page.keyboard.press('Space')
    await clickSlot3D(page, 'slot-1')

    await expect(page.getByTestId('build-hint')).toContainText('slot-1')
    await expect(page.getByTestId('build-item-basic_cannon')).toBeEnabled()
    await expect(page.getByTestId('build-item-naval_mine')).toBeDisabled()

    // Xây Ụ Pháo Cơ Bản bằng phím tắt [1] (150 vàng)
    await page.keyboard.press('1')
    const inspector = page.getByTestId('turret-inspector')
    await expect(inspector).toBeVisible()
    await expect(page.getByTestId('inspector-level')).toContainText('Cấp 1/3')

    // Đổi chế độ ưu tiên mục tiêu
    for (const p of ['strongest', 'weakest', 'closest', 'first'] as const) {
      await page.getByTestId(`priority-${p}`).click()
      const currentPriority = await page.evaluate(
        () => window.__RIVER_SIEGE_DEBUG__!.getState().turrets[0]?.targetPriority,
      )
      expect(currentPriority).toBe(p)
    }

    // Tiếp tục & tua nhẹ để tích đủ vàng nâng cấp lên cấp 3 (cần 120 + 240 = 360 vàng)
    await page.keyboard.press('Space')
    await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.stepSimulation(6))
    await page.keyboard.press('Space')

    // Nâng cấp Cấp 1 -> 2 -> 3
    await page.getByTestId('upgrade-turret-btn').click()
    await expect(page.getByTestId('inspector-level')).toContainText('Cấp 2/3')

    await page.getByTestId('upgrade-turret-btn').click()
    await expect(page.getByTestId('inspector-level')).toContainText('Cấp 3/3 (III) · MAX')
    await expect(page.getByTestId('upgrade-turret-btn')).toBeDisabled()

    // Bán ụ súng (đã đầu tư 150 + 120 + 240 = 510 -> hoàn 70% = 357 vàng)
    const goldBeforeSell = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().gold)
    await page.getByTestId('sell-turret-btn').click()
    await expect(inspector).toBeHidden()
    const stateAfterSell = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState())
    expect(stateAfterSell.turrets.length).toBe(0)
    expect(Math.round(stateAfterSell.gold - goldBeforeSell)).toBe(357)

    expect(errors).toEqual([])
  })

  test('4. Water Trap: 3D Select, Build, Inspect, SaveModal Auto-Pause/Hotkey Guard & Sell 70%', async ({
    page,
  }) => {
    const errors = await attachErrorCollector(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Vào trận' }).first().click()
    await waitForEngineReady(page)

    // Chọn ô nước slot-7 trên bản đồ 3D
    await clickSlot3D(page, 'slot-7')
    await expect(page.getByTestId('build-hint')).toContainText('slot-7')
    await expect(page.getByTestId('build-item-chain_barrier')).toBeEnabled()
    await expect(page.getByTestId('build-item-basic_cannon')).toBeDisabled()

    // Mở SaveModal khi đang chọn ô nước: game phải tự pause và phím [1] không được xây bẫy phía sau
    await page.getByTestId('open-save-btn').click()
    await expect(page.getByTestId('save-modal')).toBeVisible()
    const pausedWhileModal = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().paused)
    expect(pausedWhileModal).toBe(true)

    await page.keyboard.press('1')
    const trapsDuringModal = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().traps.length)
    expect(trapsDuringModal).toBe(0)

    // Đóng SaveModal bằng Escape -> khôi phục trạng thái chạy
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('save-modal')).toBeHidden()
    const pausedAfterClose = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().paused)
    expect(pausedAfterClose).toBe(false)

    // Tạm dừng, xây Xích Sắt Chắn Sông (160 vàng) và kiểm tra Trap Inspector
    await page.keyboard.press('Space')
    await page.getByTestId('build-item-chain_barrier').click()

    const trapInspector = page.getByTestId('trap-inspector')
    await expect(trapInspector).toBeVisible()
    await expect(trapInspector).toContainText('Xích Sắt Chắn Sông')
    await expect(trapInspector).toContainText('Bẫy bền vững')
    await expect(trapInspector).toContainText('-65%')

    // Bán bẫy sông (hoàn 70% của 160 = 112 vàng)
    const goldBeforeSell = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().gold)
    await page.getByTestId('sell-trap-btn').click()
    await expect(trapInspector).toBeHidden()
    const stateAfter = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState())
    expect(stateAfter.traps.length).toBe(0)
    expect(Math.round(stateAfter.gold - goldBeforeSell)).toBe(112)

    expect(errors).toEqual([])
  })

  test('5. Active Skills [Q]/[W] & Camera Zoom / Pan / Reset [R]', async ({ page }) => {
    const errors = await attachErrorCollector(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Vào trận' }).first().click()
    await waitForEngineReady(page)

    // Kiểm tra Zoom bằng con lăn chuột & Pan bằng phím mũi tên & Reset [R]
    await page.mouse.move(640, 400)
    await page.mouse.wheel(0, -300)
    await page.keyboard.down('ArrowRight')
    await page.waitForTimeout(280)
    await page.keyboard.up('ArrowRight')
    await page.waitForTimeout(150)

    const camMoved = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getCameraInfo())
    expect(camMoved.zoom).toBeGreaterThan(1.03)
    expect(Math.hypot(camMoved.panX, camMoved.panZ)).toBeGreaterThan(0.5)

    // Bấm R để đặt lại camera
    await page.keyboard.press('r')
    await page.waitForTimeout(550)
    const camReset = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getCameraInfo())
    expect(Math.abs(camReset.zoom - 1)).toBeLessThan(0.05)
    expect(Math.hypot(camReset.panX, camReset.panZ)).toBeLessThan(0.5)

    // Kích hoạt Kỹ năng 2: Pháo Thượng Nguồn [W] (200 vàng -> 1,500 sát thương lên Thành A)
    await page.keyboard.press('w')
    await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.stepSimulation(2.2))
    const afterBarrage = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState())
    expect(afterBarrage.castleA.hp).toBeLessThanOrEqual(3500)
    expect(afterBarrage.skills.upstream_barrage.cooldownRemaining).toBeGreaterThan(10)

    // Kích hoạt Kỹ năng 1: Tàu Cảm Tử [Q] (120 vàng)
    await page.keyboard.press('q')
    const afterFireShip = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState())
    expect(afterFireShip.fireShips.length).toBe(1)
    expect(afterFireShip.skills.fire_ship.cooldownRemaining).toBeGreaterThan(5)

    expect(errors).toEqual([])
  })

  test('6. Full Battle to Victory, Star Rating & Automatic Level 2 Unlock', async ({ page }) => {
    const errors = await attachErrorCollector(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Vào trận' }).first().click()
    await waitForEngineReady(page)

    // Xây dựng đội hình phòng thủ Ải 1 (Tên lửa + Pháo)
    await clickSlot3D(page, 'slot-2')
    await page.getByTestId('build-item-rocket_turret').click()
    await clickSlot3D(page, 'slot-3')
    await page.getByTestId('build-item-basic_cannon').click()

    // Giả lập toàn bộ trận đấu với bổ sung hỏa lực & kỹ năng chủ động để thắng chắc chắn
    for (let cycle = 0; cycle < 18; cycle++) {
      const status = await page.evaluate(() => {
        const dbg = window.__RIVER_SIEGE_DEBUG__!
        dbg.stepSimulation(8)
        return dbg.getState().status
      })
      if (status !== 'playing') break

      const s = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState())
      if (s.turrets.length < 4 && s.gold >= 250) {
        await clickSlot3D(page, s.turrets.length === 2 ? 'slot-4' : 'slot-1')
        const rocketBtn = page.getByTestId('build-item-rocket_turret')
        if (await rocketBtn.isEnabled()) await rocketBtn.click()
      }
      if (s.skills.upstream_barrage.cooldownRemaining <= 0 && s.gold >= 200) {
        await page.keyboard.press('w')
      }
      if (s.skills.fire_ship.cooldownRemaining <= 0 && s.gold >= 120) {
        await page.keyboard.press('q')
      }
    }

    // Xác minh màn hình Chiến thắng & sao
    const modal = page.getByTestId('game-over-modal')
    await expect(modal).toBeVisible()
    await expect(modal).toContainText('CHIẾN THẮNG!')
    await expect(modal.getByRole('button', { name: 'Ải tiếp theo' })).toBeVisible()

    // Chuyển sang Ải 2 (đã tự động mở khóa)
    await modal.getByRole('button', { name: 'Ải tiếp theo' }).click()
    await waitForEngineReady(page)
    await expect(page.getByText('Ải 2: Khúc Cua Chữ S')).toBeVisible()

    expect(errors).toEqual([])
  })

  test('7. Defeat Flow, Replay & Level 5 Multi-Branch Citadel Boss Banner', async ({ page }) => {
    const errors = await attachErrorCollector(page)
    await page.goto('/')

    // Nhập save mở khóa đủ 5 ải
    await page.getByRole('button', { name: /Sao lưu \/ Khôi phục/i }).click()
    const saveModal = page.getByTestId('save-modal')
    await saveModal.locator('input[type="text"]').fill(encodeAllUnlockedSave())
    await saveModal.getByRole('button', { name: 'Nhập mã' }).click()
    await page.keyboard.press('Escape')

    // Vào Ải 5 (2 nhánh sông hội tụ + Boss Wave 6)
    await page.getByRole('button', { name: 'Vào trận' }).last().click()
    await waitForEngineReady(page)
    await expect(page.getByText('Ải 5: Pháo Đài Thượng Nguồn')).toBeVisible()

    // 7a. Không xây phòng thủ -> để Thành B thất thủ nhằm kiểm thử luồng THẤT BẠI & Chơi lại
    for (let i = 0; i < 12; i++) {
      const status = await page.evaluate(() => {
        const dbg = window.__RIVER_SIEGE_DEBUG__!
        dbg.stepSimulation(8)
        return dbg.getState().status
      })
      if (status !== 'playing') break
    }
    const loseModal = page.getByTestId('game-over-modal')
    await expect(loseModal).toBeVisible()
    await expect(loseModal).toContainText('THẤT BẠI')

    // Bấm Chơi lại -> trận mới khôi phục đầy đủ HP & vàng
    await loseModal.getByRole('button', { name: 'Chơi lại' }).click()
    await waitForEngineReady(page)
    await expect(page.getByTestId('castle-b-hp')).toContainText('12000 / 12000')

    // 7b. Xây đội hình phòng thủ 2 nhánh (Railgun + Rocket + Tesla + Chain Barrier) để sống tới Đợt 6 (Boss)
    await page.keyboard.press('Space')
    await clickSlot3D(page, 'slot-2')
    await page.getByTestId('build-item-rocket_turret').click()
    await clickSlot3D(page, 'slot-6')
    await page.getByTestId('build-item-rocket_turret').click()
    await clickSlot3D(page, 'slot-11')
    await page.getByTestId('build-item-chain_barrier').click()
    await page.keyboard.press('Space')

    // Tiến qua từng đợt, bổ sung ụ súng và nâng cấp để giữ Thành B sống tới khi Boss xuất hiện ở Đợt 6
    const extraLandSlots = ['slot-8', 'slot-4', 'slot-1', 'slot-7', 'slot-5']
    let nextExtra = 0
    for (let step = 0; step < 30; step++) {
      const state = await page.evaluate(() => {
        const dbg = window.__RIVER_SIEGE_DEBUG__!
        dbg.stepSimulation(6)
        return dbg.getState()
      })
      if (state.ships.some((sh) => sh.typeId === 'super_dreadnought')) break
      if (state.status !== 'playing') break

      if (state.canCallNextWaveEarly) {
        await page.keyboard.press('e')
      }
      if (nextExtra < extraLandSlots.length && state.gold >= 450) {
        await clickSlot3D(page, extraLandSlots[nextExtra++])
        const teslaBtn = page.getByTestId('build-item-tesla_tower')
        if (await teslaBtn.isEnabled()) await teslaBtn.click()
      } else if (state.gold >= 380 && state.turrets.length > 0) {
        const upgradable = state.turrets.find((t) => t.level < 3)
        if (upgradable) {
          await clickSlot3D(page, upgradable.slotId)
          const upBtn = page.getByTestId('upgrade-turret-btn')
          if (await upBtn.isVisible() && (await upBtn.isEnabled())) await upBtn.click()
        }
      }
    }

    await expect(page.getByTestId('boss-hp-banner')).toBeVisible()
    await expect(page.getByTestId('boss-hp-banner')).toContainText('BOSS: Siêu Hạm Pháo Đài')

    expect(errors).toEqual([])
  })

  test('8. Upgraded Steampunk UI: Codex Modal, Custom Icons, Hover DPS Tooltip, Tactical Toast & Quality Toggle', async ({
    page,
  }) => {
    const errors = await attachErrorCollector(page)
    await page.goto('/')

    // 8a. Kiểm tra Bách khoa (Codex Modal) trên Campaign Map 2.0
    await page.getByTestId('open-codex-btn').click()
    const codex = page.getByTestId('codex-modal')
    await expect(codex).toBeVisible()
    await expect(codex).toContainText('Bách khoa Hạm đội & Vũ khí')
    await expect(codex).toContainText('Đại Pháo Tối Tân')
    await codex.getByRole('button', { name: '5 Bẫy Sông' }).click()
    await expect(codex).toContainText('Trạm Phóng Ngư Lôi')
    await codex.getByRole('button', { name: '5 Tàu Chiến Địch' }).click()
    await expect(codex).toContainText('Siêu Hạm Pháo Đài (Boss)')
    await page.keyboard.press('Escape')
    await expect(codex).toBeHidden()

    // 8b. Vào Ải 1: kiểm tra 12 icon PNG tải sạch, Tooltip DPS khi hover, Quality toggle & Tactical Toast
    await page.getByRole('button', { name: 'Vào trận' }).first().click()
    await waitForEngineReady(page)

    const loadedIcons = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'))
      return imgs.map((img) => ({
        src: img.getAttribute('src'),
        ok: img.complete && img.naturalWidth > 0,
      }))
    })
    expect(loadedIcons.length).toBeGreaterThanOrEqual(12)
    for (const ic of loadedIcons) {
      expect(ic.ok, `Icon ${ic.src} should load cleanly`).toBe(true)
    }

    // Hover vào thẻ Ụ Lôi Điện (ngay cả khi chưa chọn ô) -> hiện Tooltip DPS & gợi ý khắc chế
    await page.getByTestId('build-card-tesla_tower').hover()
    const tooltip = page.getByTestId('item-tooltip')
    await expect(tooltip).toBeVisible()
    await expect(tooltip).toContainText('Ụ Lôi Điện')
    await expect(tooltip).toContainText('DPS')

    // Kiểm tra chuyển đổi Chất lượng đồ họa Cao <-> Nhẹ
    const qualityBtn = page.getByTestId('quality-btn')
    await expect(qualityBtn).toContainText('Cao')
    await qualityBtn.click()
    await expect(qualityBtn).toContainText('Nhẹ')
    await qualityBtn.click()
    await expect(qualityBtn).toContainText('Cao')

    // Gọi đợt 1 sớm -> hiện Tactical Toast thông báo đợt thuyền bắt đầu
    await page.keyboard.press('e')
    await expect(page.getByTestId('tactical-toast')).toBeVisible()
    await expect(page.getByTestId('tactical-toast')).toContainText('Đợt thuyền 1/4 bắt đầu!')

    // Xây ụ pháo & kiểm tra chiến tích sát thương tăng sau giao tranh
    await clickSlot3D(page, 'slot-2')
    await page.getByTestId('build-item-rocket_turret').click()
    await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.stepSimulation(8))
    const turret = await page.evaluate(() => window.__RIVER_SIEGE_DEBUG__!.getState().turrets[0])
    expect(turret.totalDamage).toBeGreaterThan(0)

    expect(errors).toEqual([])
  })
})
