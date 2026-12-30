// [LỚP 1: DATA] - Danh sách chiến dịch 5 ải dọc Đại Trường Hà.
import level01Json from './level-01.json'
import level02Json from './level-02.json'
import level03Json from './level-03.json'
import level04Json from './level-04.json'
import level05Json from './level-05.json'
import type { LevelDef } from '../types'

export const LEVEL_01 = level01Json as unknown as LevelDef
export const LEVEL_02 = level02Json as unknown as LevelDef
export const LEVEL_03 = level03Json as unknown as LevelDef
export const LEVEL_04 = level04Json as unknown as LevelDef
export const LEVEL_05 = level05Json as unknown as LevelDef

export const CAMPAIGN_LEVELS: LevelDef[] = [
  LEVEL_01,
  LEVEL_02,
  LEVEL_03,
  LEVEL_04,
  LEVEL_05,
]

export const LEVELS_BY_ID: Record<string, LevelDef> = Object.fromEntries(
  CAMPAIGN_LEVELS.map((level) => [level.id, level]),
)
