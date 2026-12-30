// [LỚP 1: DATA] - Điểm truy cập có kiểu cho các file JSON cấu hình.
import shipsJson from './ships.json'
import turretsJson from './turrets.json'
import {
  CAMPAIGN_LEVELS,
  LEVEL_01,
  LEVEL_02,
  LEVEL_03,
  LEVEL_04,
  LEVEL_05,
  LEVELS_BY_ID,
} from './levels'
import type { BuildItemDef, LevelDef, ShipDef } from './types'

export const SHIPS = shipsJson as unknown as Record<string, ShipDef>
export const BUILD_ITEMS = turretsJson as unknown as Record<string, BuildItemDef>
export { CAMPAIGN_LEVELS, LEVEL_01, LEVEL_02, LEVEL_03, LEVEL_04, LEVEL_05 }
export const LEVELS: Record<string, LevelDef> = LEVELS_BY_ID
