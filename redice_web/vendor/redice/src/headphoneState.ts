// 耳机配饰的佩戴时序常量（与 RedIce007/YIERBUBU 上游 headphoneState.ts 的导出值一致）。
// 本项目的键鼠舞台目前只绘制「已佩戴」静态造型与听歌律动，佩戴/摘下的过渡动画留待后续版本。
export const HEADPHONE_PUT_ON_MS = 1_850;
export const HEADPHONE_TAKE_OFF_MS = 1_550;
export const EARPODS_PUT_ON_MS = 3_400;
export const EARPODS_TAKE_OFF_MS = 3_333;

export type HeadphonePhase = 'off' | 'puttingOn' | 'wearing' | 'takingOff';