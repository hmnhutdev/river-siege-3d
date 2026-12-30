// [LỚP 3B: UI] - Siêu dữ liệu hiển thị (icon Steampunk, thẻ loại sát thương, gợi ý khắc chế, mô tả Bách khoa).
import type { BuildItemDef, SkillId } from '../data/types'

export interface ItemVisualMeta {
  icon: string
  shortName: string
  roleTags: string[]
  counterTip: string
}

export const ITEM_META: Record<string, ItemVisualMeta> = {
  basic_cannon: {
    icon: '/icons/basic_cannon.png',
    shortName: 'Pháo Cơ Bản',
    roleTags: ['Đơn mục tiêu', 'Giá rẻ'],
    counterTip: 'Phòng thủ đa dụng đầu trận, tối ưu chi phí chống Xuồng Trinh Sát.',
  },
  rocket_turret: {
    icon: '/icons/rocket_turret.png',
    shortName: 'Ụ Tên Lửa',
    roleTags: ['Nổ AOE 3.0', 'Chống đàn'],
    counterTip: 'Khắc chế hiệu quả các đợt thuyền đông đi sát nhau ở khúc cua.',
  },
  mortar: {
    icon: '/icons/mortar.png',
    shortName: 'Pháo Cối',
    roleTags: ['Đạn parabol', 'AOE 4.2'],
    counterTip: 'Tầm bắn cực xa, dội pháo diện rộng từ vị trí an toàn sau bờ.',
  },
  tesla_tower: {
    icon: '/icons/tesla_tower.png',
    shortName: 'Ụ Lôi Điện',
    roleTags: ['Sét lan 3 mục tiêu', 'Làm chậm -40%'],
    counterTip: 'Làm chậm hạm đội địch và giật sét lan sang 2 thuyền kế cận.',
  },
  railgun: {
    icon: '/icons/railgun.png',
    shortName: 'Đại Pháo',
    roleTags: ['Xuyên giáp', 'Tầm 18'],
    counterTip: 'Vũ khí tối thượng khắc chế Thiết Giáp Hạm và Boss Siêu Hạm Pháo Đài.',
  },
  naval_mine: {
    icon: '/icons/naval_mine.png',
    shortName: 'Thủy Lôi',
    roleTags: ['Nổ 1 lần', 'Xuyên giáp AOE'],
    counterTip: 'Gây 350 sát thương chuẩn diện rộng — lý tưởng để hạ nhanh tàu bọc thép.',
  },
  chain_barrier: {
    icon: '/icons/chain_barrier.png',
    shortName: 'Xích Chắn',
    roleTags: ['Bền vững', 'Làm chậm -65%'],
    counterTip: 'Giữ chân địch cực lâu ngay trong tầm bắn tập trung của các ụ bờ.',
  },
  submerged_spikes: {
    icon: '/icons/submerged_spikes.png',
    shortName: 'Cọc Ngầm',
    roleTags: ['Bền vững', 'Sát thương chuẩn'],
    counterTip: 'Rỉa máu xuyên giáp liên tục và giảm 25% tốc độ mọi tàu đi qua.',
  },
  harpoon_station: {
    icon: '/icons/harpoon_station.png',
    shortName: 'Trạm Harpoon',
    roleTags: ['Bền vững', 'Làm chậm -45%'],
    counterTip: 'Phóng lao xuyên giáp tầm rộng 4.2, vừa kìm tốc vừa gây sát thương cao.',
  },
  torpedo_launcher: {
    icon: '/icons/torpedo_launcher.png',
    shortName: 'Trạm Ngư Lôi',
    roleTags: ['Bền vững', 'AOE xuyên giáp'],
    counterTip: 'Phóng ngư lôi nổ diện rộng dưới mặt nước — cực mạnh ở nhánh sông hẹp.',
  },
}

export const SKILL_META: Record<SkillId, { icon: string; shortName: string; desc: string }> = {
  fire_ship: {
    icon: '/icons/fire_ship.png',
    shortName: 'Tàu Cảm Tử',
    desc: 'Chạy ngược dòng nổ AOE (450 dmg xuyên giáp) hoặc lao thẳng Thành A (1.200 dmg).',
  },
  upstream_barrage: {
    icon: '/icons/upstream_barrage.png',
    shortName: 'Pháo Thượng Nguồn',
    desc: 'Bắn loạt 3 quả đại bác parabol từ Thành B giáng thẳng Thành A (1.500 dmg).',
  },
}

export const SHIP_LORE: Record<string, { role: string; tip: string }> = {
  scout_skiff: {
    role: 'Tốc độ cao · Không giáp',
    tip: 'Di chuyển nhanh theo bầy — dùng Pháo Cơ Bản, Tên Lửa hoặc Xích Chắn.',
  },
  armored_boat: {
    role: 'Giáp nhẹ · Cân bằng',
    tip: 'Giáp 5 giảm sát thương đạn thường — kết hợp Tên Lửa hoặc Bẫy sông xuyên giáp.',
  },
  steam_gunboat: {
    role: 'Hạng trung · Giáp 10',
    tip: 'Máu 1.200 — nên dùng Ụ Lôi Điện làm chậm để Pháo Cối & Đại Pháo bắn bồi.',
  },
  heavy_ironclad: {
    role: 'Hạng nặng · Giáp 25',
    tip: 'Kháng đạn thường rất tốt — khắc chế bằng Đại Pháo Railgun & Ngư Lôi xuyên giáp.',
  },
  super_dreadnought: {
    role: 'BOSS · 12.000 HP · Giáp 40',
    tip: 'Đặt chế độ "Máu cao" trên Đại Pháo cấp 3, kìm tốc bằng Xích Chắn + Lôi Điện!',
  },
}

export function computeDisplayDps(def: BuildItemDef): number {
  if (def.placement === 'land') {
    return Math.round(def.damage * def.fireRate)
  }
  return def.damage
}
