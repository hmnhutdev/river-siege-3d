# KẾ HOẠCH TRIỂN KHAI GIAI ĐOẠN 1 (GREYBOX) - RIVER SIEGE 3D

Tài liệu này chứa toàn bộ thiết kế kiến trúc, dữ liệu cân bằng (JSON) và chuỗi Prompt từng bước để xây dựng hoàn chỉnh bản **Greybox 3D** chạy mượt 60FPS trên trình duyệt, sẵn sàng nâng cấp đồ họa/animation ở các giai đoạn sau.

## 1. Khởi tạo dự án

Chạy lệnh sau để tạo dự án nền tảng (Vite + React + TypeScript + Three.js + Tailwind CSS):

```bash
npm create vite@latest river-siege-3d -- --template react-ts
cd river-siege-3d
npm install three @types/three howler @types/howler tailwindcss @tailwindcss/vite
```

### Cấu trúc thư mục chuẩn (3 lớp tách biệt)

```text
river-siege-3d/
├── ARCHITECTURE.md           # Luật kiến trúc bắt buộc AI tuân thủ
└── src/
    ├── main.tsx
    ├── data/                 # [LỚP 1: DATA]
    │   ├── types.ts
    │   ├── ships.json
    │   ├── turrets.json
    │   └── levels/
    │       └── level-01.json
    ├── engine/               # [LỚP 2: SIMULATION - Pure TypeScript]
    │   ├── EventBus.ts       # Hệ thống sự kiện để sau này gắn VFX/SFX/Animation
    │   ├── RiverPath.ts      # Đường cong dòng sông (Catmull-Rom)
    │   ├── WaveManager.ts    # Điều phối đợt thuyền từ Thành A
    │   ├── CombatSystem.ts   # Tìm mục tiêu, bắn đạn, bẫy sông, phản công Thành A
    │   ├── SaveManager.ts    # Lưu tiến trình vào localStorage + Export/Import
    │   └── GameEngine.ts     # Vòng lặp chính & quản lý trạng thái trận đấu
    ├── renderer/             # [LỚP 3A: 3D RENDER - Three.js]
    │   ├── GreyboxFactory.ts # Tạo khối hình học 3D (sau này thay bằng file .glb)
    │   ├── RiverRenderer.ts  # Vẽ sông, bờ đất, Thành A, Thành B, ô đặt súng
    │   ├── EntityRenderer.ts # Đồng bộ thuyền, ụ súng, bẫy, đạn (Object Pooling)
    │   └── SceneManager.ts   # Camera Isometric, Ánh sáng, Raycaster click chuột
    └── ui/                   # [LỚP 3B: HUD - React + Tailwind]
        ├── HUD.tsx           # Máu Thành A/B, Vàng, Đợt thuyền, 1x/2x, Pause
        ├── BuildMenu.tsx     # Thanh chọn mua ụ súng & bẫy
        └── GameOverModal.tsx # Màn hình Thắng/Thua & Chơi lại
```

## 2. File Luật Kiến Trúc (`ARCHITECTURE.md`)

Tạo file `ARCHITECTURE.md` ở thư mục gốc với nội dung sau:

```markdown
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
```

## 3. Dữ liệu cấu hình chuẩn (JSON)

### A. `src/data/ships.json` (5 cấp thuyền từ yếu đến mạnh)

```json
{
  "scout_skiff": {
    "id": "scout_skiff",
    "name": "Xuồng Trinh Sát",
    "maxHp": 150,
    "speed": 3.8,
    "armor": 0,
    "rewardGold": 25,
    "castleDamage": 300,
    "color": "#c28e5c",
    "scale": [1.0, 0.5, 1.8]
  },
  "armored_boat": {
    "id": "armored_boat",
    "name": "Thuyền Bọc Thép",
    "maxHp": 500,
    "speed": 2.6,
    "armor": 5,
    "rewardGold": 55,
    "castleDamage": 600,
    "color": "#6b7280",
    "scale": [1.3, 0.8, 2.4]
  },
  "steam_gunboat": {
    "id": "steam_gunboat",
    "name": "Tàu Hơi Nước",
    "maxHp": 1200,
    "speed": 2.2,
    "armor": 10,
    "rewardGold": 110,
    "castleDamage": 1200,
    "color": "#4b5563",
    "scale": [1.6, 1.1, 3.0]
  },
  "heavy_ironclad": {
    "id": "heavy_ironclad",
    "name": "Thiết Giáp Hạm",
    "maxHp": 3500,
    "speed": 1.5,
    "armor": 25,
    "rewardGold": 250,
    "castleDamage": 2500,
    "color": "#374151",
    "scale": [2.0, 1.4, 3.8]
  },
  "super_dreadnought": {
    "id": "super_dreadnought",
    "name": "Siêu Hạm Pháo Đài (Boss)",
    "maxHp": 12000,
    "speed": 1.0,
    "armor": 40,
    "rewardGold": 1000,
    "castleDamage": 5000,
    "color": "#991b1b",
    "scale": [2.6, 2.0, 5.0]
  }
}
```

### B. `src/data/turrets.json` (5 ụ súng bờ sông & 3 bẫy sông cơ bản cho Giai đoạn 1)

```json
{
  "basic_cannon": {
    "id": "basic_cannon",
    "name": "Ụ Pháo Cơ Bản",
    "placement": "land",
    "cost": 150,
    "damage": 45,
    "range": 10,
    "fireRate": 1.2,
    "projectileSpeed": 22,
    "aoeRadius": 0,
    "slowFactor": 0,
    "color": "#64748b"
  },
  "rocket_turret": {
    "id": "rocket_turret",
    "name": "Ụ Tên Lửa",
    "placement": "land",
    "cost": 250,
    "damage": 75,
    "range": 12,
    "fireRate": 0.7,
    "projectileSpeed": 18,
    "aoeRadius": 3.0,
    "slowFactor": 0,
    "color": "#dc2626"
  },
  "mortar": {
    "id": "mortar",
    "name": "Pháo Cối",
    "placement": "land",
    "cost": 380,
    "damage": 160,
    "range": 16,
    "fireRate": 0.4,
    "projectileSpeed": 14,
    "aoeRadius": 4.2,
    "slowFactor": 0,
    "color": "#78350f"
  },
  "tesla_tower": {
    "id": "tesla_tower",
    "name": "Ụ Lôi Điện",
    "placement": "land",
    "cost": 450,
    "damage": 65,
    "range": 9.5,
    "fireRate": 1.5,
    "projectileSpeed": 40,
    "aoeRadius": 0,
    "slowFactor": 0.4,
    "color": "#0284c7"
  },
  "railgun": {
    "id": "railgun",
    "name": "Đại Pháo Tối Tân",
    "placement": "land",
    "cost": 650,
    "damage": 350,
    "range": 18,
    "fireRate": 0.5,
    "projectileSpeed": 50,
    "aoeRadius": 0,
    "armorPierce": true,
    "slowFactor": 0,
    "color": "#eab308"
  },
  "naval_mine": {
    "id": "naval_mine",
    "name": "Mìn Nổi Thủy Lôi",
    "placement": "water",
    "cost": 80,
    "damage": 350,
    "range": 2.2,
    "aoeRadius": 3.5,
    "consumable": true,
    "color": "#1f2937"
  },
  "chain_barrier": {
    "id": "chain_barrier",
    "name": "Xích Sắt Chắn Sông",
    "placement": "water",
    "cost": 160,
    "damage": 20,
    "range": 2.5,
    "slowFactor": 0.65,
    "consumable": false,
    "color": "#475569"
  },
  "submerged_spikes": {
    "id": "submerged_spikes",
    "name": "Bẫy Cọc Ngầm",
    "placement": "water",
    "cost": 120,
    "damage": 60,
    "range": 2.5,
    "slowFactor": 0.25,
    "consumable": false,
    "color": "#854d0e"
  }
}
```

### C. `src/data/levels/level-01.json`

```json
{
  "id": "level-01",
  "name": "Ải 1: Khúc Sông Hiểm Trở",
  "startingGold": 450,
  "passiveGoldPerSec": 18,
  "castleA": { "maxHp": 5000, "position": [-22, 0, -12] },
  "castleB": { "maxHp": 10000, "position": [22, 0, 12] },
  "riverPath": [
    [-20, 0, -10],
    [-12, 0, -4],
    [-4, 0, -8],
    [4, 0, 2],
    [12, 0, -2],
    [20, 0, 10]
  ],
  "buildSlots": [
    { "id": "slot-1", "type": "land", "position": [-12, 1, -10] },
    { "id": "slot-2", "type": "land", "position": [-6, 1, 0] },
    { "id": "slot-3", "type": "land", "position": [2, 1, -6] },
    { "id": "slot-4", "type": "land", "position": [10, 1, 6] },
    { "id": "slot-5", "type": "land", "position": [15, 1, -6] },
    { "id": "slot-6", "type": "water", "position": [-4, 0, -8] },
    { "id": "slot-7", "type": "water", "position": [8, 0, 0] }
  ],
  "waves": [
    {
      "waveNumber": 1,
      "delayBeforeStart": 3,
      "spawns": [{ "shipType": "scout_skiff", "count": 5, "interval": 1.8 }]
    },
    {
      "waveNumber": 2,
      "delayBeforeStart": 7,
      "spawns": [
        { "shipType": "scout_skiff", "count": 4, "interval": 1.4 },
        { "shipType": "armored_boat", "count": 2, "interval": 3.0 }
      ]
    },
    {
      "waveNumber": 3,
      "delayBeforeStart": 8,
      "spawns": [
        { "shipType": "armored_boat", "count": 3, "interval": 2.5 },
        { "shipType": "steam_gunboat", "count": 2, "interval": 4.0 }
      ]
    },
    {
      "waveNumber": 4,
      "delayBeforeStart": 10,
      "spawns": [
        { "shipType": "steam_gunboat", "count": 2, "interval": 3.0 },
        { "shipType": "heavy_ironclad", "count": 1, "interval": 5.0 }
      ]
    }
  ]
}
```

## 4. Chuỗi 5 Prompt hoàn thiện toàn bộ Giai đoạn 1

Hãy gửi lần lượt từng Prompt dưới đây vào AI IDE (Antigravity / Cursor / Windsurf). Chạy thử trình duyệt sau mỗi Prompt và **commit Git** khi thấy chạy mượt.

### Prompt 1: Dựng lõi Simulation & Đường sông (Chưa có bắn súng)

> "Đọc kỹ `ARCHITECTURE.md` và các file JSON trong `src/data/`. Hãy triển khai:
>
> 1. `src/data/types.ts` định nghĩa đầy đủ interface cho Level, Ship, Turret, Trap, Projectile, BuildSlot và GameState.
>
> 2. `src/engine/EventBus.ts` dạng pub/sub nhẹ để phát sự kiện game.
>
> 3. `src/engine/RiverPath.ts` dùng toán học nội suy Catmull-Rom (pure TS, không import Three.js) nhận vào mảng tọa độ `riverPath` và cung cấp hàm `getPointAt(t)` trả về `{x, y, z, yaw}` với `t` từ 0 đến 1.
>
> 4. `src/engine/WaveManager.ts` và `src/engine/GameEngine.ts` chạy vòng lặp spawn thuyền từ `level-01.json`, di chuyển thuyền dọc sông, trừ máu Thành B khi thuyền chạm đích (`t >= 1`), và cộng `passiveGoldPerSec`."

### Prompt 2: Dựng khung cảnh 3D Greybox & Camera Isometric

> "Tuân thủ `ARCHITECTURE.md`. Hãy xây dựng lớp `src/renderer/`:
>
> 1. `GreyboxFactory.ts`: Tạo các mesh hình học cơ bản cho từng loại thuyền (hình hộp thuôn dài theo `scale` và `color` trong `ships.json`), Thành A (đỏ), Thành B (xanh dương), và ô `buildSlots` (vòng tròn xanh lá cho đất, vòng tròn xanh dương cho nước).
>
> 2. `RiverRenderer.ts`: Vẽ mặt phẳng nền đất, dải sông uốn lượn đi qua các điểm `riverPath`, 2 thành và các `buildSlots`.
>
> 3. `EntityRenderer.ts` & `SceneManager.ts`: Khởi tạo Three.js với Camera góc nhìn Isometric, ánh sáng Directional + Ambient, vòng lặp `requestAnimationFrame` gọi `gameEngine.update(dt)` và đồng bộ vị trí/góc xoay thuyền lên màn hình.
>
> 4. Kết nối vào `App.tsx` để mở trình duyệt lên là thấy thuyền chạy mượt từ Thành A đến Thành B."

### Prompt 3: Hệ thống đặt Ụ súng, Bẫy sông & Chiến đấu (Combat)

> "Tiếp tục tuân thủ `ARCHITECTURE.md`. Hãy xây dựng tính năng xây dựng và chiến đấu:
>
> 1. Trong `GameEngine.ts`: Thêm hàm `buildItem(slotId, itemId)` kiểm tra đủ vàng và đúng loại ô (`land` hoặc `water`), trừ vàng và tạo ụ súng/bẫy.
>
> 2. Tạo `src/engine/CombatSystem.ts`:
>
>    * Ụ súng tự tìm thuyền trong tầm `range` (ưu tiên thuyền có `t` lớn nhất - gần Thành B nhất), xoay nòng hướng về mục tiêu và bắn đạn theo `fireRate`.
>
>    * Đạn bay đến mục tiêu, gây sát thương (có tính `armor`, `armorPierce`, `aoeRadius`, và hiệu ứng làm chậm `slowFactor`).
>
>    * Bẫy sông kích hoạt khi thuyền đi vào vùng `range` (mìn nổ 1 lần rồi biến mất; xích sắt & cọc ngầm làm chậm và gây sát thương theo thời gian).
>
>    * Khi thuyền bị phá hủy: cộng `rewardGold`, đồng thời **trừ máu Thành A** tương ứng với một lượng sát thương phản công (ví dụ bằng `rewardGold * 4`) để người chơi dần phá hủy Thành A và giành chiến thắng.
>
> 3. Cập nhật `SceneManager.ts` thêm Raycaster để click vào `buildSlots` trên bản đồ 3D và hiển thị vòng tròn tầm bắn (`range`) khi chọn ô."

### Prompt 4: Giao diện HUD & Thanh chọn mua (React + Tailwind)

> "Xây dựng lớp `src/ui/` phủ lên trên Canvas 3D (không chặn click chuột vào bản đồ ở vùng trống):
>
> 1. `HUD.tsx`: Thanh máu Thành A (góc trên trái), Tên ải & Đợt thuyền hiện tại (giữa trên), Vàng hiện có + tốc độ tăng vàng + nút Tua nhanh `1x / 2x` + nút Tạm dừng (góc trên phải), Thanh máu Thành B (góc dưới phải).
>
> 2. `BuildMenu.tsx`: Thanh đáy màn hình hiển thị danh sách ụ súng & bẫy từ `turrets.json` kèm giá tiền. Khi người chơi click vào một `buildSlot` trên bản đồ 3D, chỉ bật sáng các item phù hợp (`land` hoặc `water`) và đủ tiền để click xây ngay.
>
> 3. `GameOverModal.tsx`: Hiện thông báo Chiến thắng (khi máu Thành A <= 0) hoặc Thất bại (khi máu Thành B <= 0) kèm nút Chơi lại."

### Prompt 5: Lưu tiến trình Local & Hoàn thiện Game Feel cơ bản

> "Hoàn thiện các mảnh ghép cuối của Giai đoạn 1:
>
> 1. Tạo `src/engine/SaveManager.ts`: Tự động lưu tiến trình người chơi (ải đã mở khóa, điểm cao nhất) vào `localStorage`, kèm 2 hàm `exportSave()` (trả về chuỗi Base64) và `importSave(code)` để người chơi sao lưu không cần đăng nhập.
>
> 2. Lắng nghe `EventBus` trong `EntityRenderer.ts` để thêm phản hồi thị giác nhẹ cho bản Greybox: thuyền nháy trắng 0.1s khi trúng đạn (`SHIP_HIT`), và hiệu ứng khối cầu mở rộng rồi biến mất khi mìn/pháo nổ (`SHIP_DESTROYED`, `TRAP_TRIGGERED`).
>
> 3. Kiểm tra lại toàn bộ quy tắc trong `ARCHITECTURE.md` để đảm bảo `src/engine/` không bị rò rỉ bất kỳ import nào từ Three.js hay React."