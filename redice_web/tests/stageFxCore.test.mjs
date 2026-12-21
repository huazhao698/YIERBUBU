// v1.34.0 键鼠舞台纯计算核心的 Node 单元测试（node --test redice_web/tests/stageFxCore.test.mjs）。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMBO_WINDOW_MS, FRAME_MIN_MS, FRAME_TARGET_FPS, HOLD_RAMP_MS, MAX_COMBO_STACK, MAX_PROJECTIONS,
  PROJECTION_MS, TRAIL_FADE_MS,
  allocateFrame, canvasAngleForDepth, clamp, gazePixels, holdRamp, nextComboStack,
  projectionExpiresAt, stepGaze, trailStrength, upVectorForDepthAngle,
} from '../src/stageFxCore.ts';

test('常量符合方案：连击上限 3、拖尾 360ms、30fps 闸门', () => {
  assert.equal(MAX_COMBO_STACK, 3);
  assert.equal(MAX_PROJECTIONS, 6);
  assert.equal(COMBO_WINDOW_MS, 460);
  assert.equal(PROJECTION_MS, 890);
  assert.equal(HOLD_RAMP_MS, 520);
  assert.equal(TRAIL_FADE_MS, 360);
  assert.equal(FRAME_MIN_MS, 30);
  assert.equal(FRAME_TARGET_FPS, 30);
});

test('nextComboStack：空 → 1，窗口内连击逐层 +1 并封顶 3，超时重新计 1', () => {
  assert.equal(nextComboStack(null, 1000), 1);
  const first = { startedAt: 1000, stack: 1, releasedAt: null };
  assert.equal(nextComboStack(first, 1100), 2);
  assert.equal(nextComboStack({ startedAt: 1000, stack: 2, releasedAt: 1050 }, 1200), 3);
  assert.equal(nextComboStack({ startedAt: 1000, stack: 3, releasedAt: 1050 }, 1300), 3, '连击上限 3');
  assert.equal(nextComboStack(first, 1000 + COMBO_WINDOW_MS), 1, '正好到窗口边界视为新一次按键');
  assert.equal(nextComboStack(first, 1000 + COMBO_WINDOW_MS + 1), 1);
  assert.equal(nextComboStack(first, 999), 1, '时间倒退不叠层');
});

test('holdRamp：0 → 1 单调缓出，超时不溢出', () => {
  assert.equal(holdRamp(0), 0);
  assert.equal(holdRamp(-50), 0);
  assert.equal(holdRamp(Number.NaN), 0);
  assert.equal(holdRamp(HOLD_RAMP_MS), 1);
  assert.equal(holdRamp(HOLD_RAMP_MS * 10), 1);
  let last = 0;
  for (const ms of [50, 120, 260, 400, 520]) {
    const value = holdRamp(ms);
    assert.ok(value > last && value <= 1, `holdRamp(${ms}) 应单调递增: ${value}`);
    last = value;
  }
  assert.ok(holdRamp(HOLD_RAMP_MS / 2) > 0.5, '缓出曲线半程应已过大半');
});

test('trailStrength：松键瞬间为 1，360ms 内线性降到 0，未松键为 1', () => {
  assert.equal(trailStrength(null, 5000), 1);
  assert.equal(trailStrength(1000, 1000), 1);
  assert.equal(trailStrength(1000, 1000 + TRAIL_FADE_MS / 2), 0.5);
  assert.equal(trailStrength(1000, 1000 + TRAIL_FADE_MS), 0);
  assert.equal(trailStrength(1000, 9999), 0);
  assert.equal(trailStrength(1000, 900), 1, '松键前不衰减');
});

test('projectionExpiresAt：按住永不过期；松键多留一段拖尾渐隐', () => {
  const base = { code: 'KeyA', startedAt: 1000, stack: 1 };
  assert.equal(projectionExpiresAt({ ...base, holding: true, heldSince: 1000, releasedAt: null }), Number.POSITIVE_INFINITY);
  assert.equal(projectionExpiresAt({ ...base, holding: false, heldSince: null, releasedAt: null }), 1000 + PROJECTION_MS);
  assert.equal(
    projectionExpiresAt({ ...base, holding: false, heldSince: null, releasedAt: 1800 }),
    1000 + PROJECTION_MS + TRAIL_FADE_MS,
  );
});

test('投影贴合键盘面：深度角 0 → 屏幕正上；有透视倾角 → 单位向量向右上倾斜', () => {
  const flat = upVectorForDepthAngle(0);
  assert.ok(Math.abs(flat.x) < 1e-9 && Math.abs(flat.y + 1) < 1e-9);
  const tilt = 0.275;
  const tilted = upVectorForDepthAngle(tilt);
  assert.ok(Math.abs(Math.hypot(tilted.x, tilted.y) - 1) < 1e-9, '必须是单位向量');
  assert.ok(tilted.x > 0.25 && tilted.y < -0.9, `应向右上倾斜: ${JSON.stringify(tilted)}`);
  assert.ok(Math.abs(tilted.x * Math.cos(tilt) + tilted.y * Math.sin(tilt)) < 1e-9, '与 (0,-1) 夹角等于深度角');
  assert.equal(canvasAngleForDepth(tilt), tilt);
  assert.ok(tilted.y < 0, '不是屏幕竖直向上时也不能指向下方');
});

test('stepGaze：单位圆限幅、时间常数缓动、限速与回正', () => {
  let g = { x: 0, y: 0 };
  // 目标远远超界（5, 5）：只能收敛到单位圆上的 (0.707, 0.707) 方向，不能越界。
  for (let i = 0; i < 400; i += 1) g = stepGaze(g, { x: 5, y: 5 }, true, 0.033, true);
  assert.ok(Math.hypot(g.x, g.y) <= 1 + 1e-9, '单位圆限幅');
  assert.ok(Math.abs(Math.hypot(g.x, g.y) - 1) < 0.02, '应接近单位圆边界');
  assert.ok(Math.abs(g.x - g.y) < 1e-3, '两个轴相等');
  assert.ok(g.x > 0.68 && g.x < 0.73);

  // 单步限速：30fps 一帧（约 33ms）最多移动 7 * dt 个单位。
  const one = stepGaze({ x: 0, y: 0 }, { x: 1, y: 0 }, true, 0.033, true);
  assert.ok(one.x <= 7 * 0.033 + 1e-9, `单步应限速: ${one.x}`);
  assert.ok(one.x > 0.1, '目标明确时应朝目标移动');

  // 时间一致性：一大步 ≈ 两小步。
  const big = stepGaze({ x: 0, y: 0 }, { x: 0.6, y: -0.4 }, true, 0.06, true);
  const halfA = stepGaze({ x: 0, y: 0 }, { x: 0.6, y: -0.4 }, true, 0.03, true);
  const halfB = stepGaze(halfA, { x: 0.6, y: -0.4 }, true, 0.03, true);
  assert.ok(Math.abs(big.x - halfB.x) < 0.03 && Math.abs(big.y - halfB.y) < 0.03, '与帧率无关');

  // 未采样 / 非激活：不追目标，回正到 0。
  let idle = g;
  const targetBefore = { ...idle };
  for (let i = 0; i < 400; i += 1) idle = stepGaze(idle, targetBefore, true, 0.033, false);
  assert.ok(Math.hypot(idle.x, idle.y) < 0.01, '非激活时应回正');
  const notSampled = stepGaze({ x: 0.5, y: 0.5 }, { x: 1, y: 1 }, false, 0.033, true);
  assert.ok(Math.hypot(notSampled.x, notSampled.y) < Math.hypot(0.5, 0.5), '未采样时不追目标');

  // dt 异常（0 / 负数 / 超大）不产生 NaN，也不瞬移。
  for (const dt of [0, -1, 5, Number.NaN]) {
    const out = stepGaze({ x: 0.2, y: 0.1 }, { x: 1, y: 0 }, true, dt, true);
    assert.ok(Number.isFinite(out.x) && Number.isFinite(out.y), `dt=${dt} 不应出现 NaN`);
    assert.ok(Math.abs(out.x) <= 1 && Math.abs(out.y) <= 1);
  }
});

test('gazePixels：像素位移限制在 ±3.2 / ±2.2', () => {
  assert.deepEqual(gazePixels({ x: 0, y: 0 }), { x: 0, y: 0 });
  const p = gazePixels({ x: 1, y: -1 });
  assert.equal(p.x, 3.2);
  assert.ok(Math.abs(p.y + 2.2) < 1e-9);
  const q = gazePixels({ x: -0.5, y: 0.5 });
  assert.ok(Math.abs(q.x + 1.6) < 1e-9 && Math.abs(q.y - 1.1) < 1e-9);
});

test('allocateFrame：隐藏暂停、恢复首帧立即放行、60Hz rAF 下稳定在 30fps', () => {
  // 隐藏：不画，时间戳不动。
  const hidden = allocateFrame(500, 480, true);
  assert.equal(hidden.draw, false);
  assert.equal(hidden.nextAt, 480);

  // 恢复可见首帧（lastAt = -1）立即画。
  const resume = allocateFrame(10_000, -1, false);
  assert.equal(resume.draw, true);
  assert.equal(resume.nextAt, 10_000);

  // 间隔不足 30ms 跳过；达到 30ms 放行。
  assert.equal(allocateFrame(10_016, 10_000, false).draw, false);
  assert.equal(allocateFrame(10_029, 10_000, false).draw, false);
  const pass = allocateFrame(10_030, 10_000, false);
  assert.equal(pass.draw, true);
  assert.equal(pass.nextAt, 10_030);

  // 模拟 1 秒 60Hz rAF：绘制次数应落在 29–31 帧之间（约 30fps）。
  let lastAt = -1;
  let draws = 0;
  let skips = 0;
  for (let t = 0; t <= 1000; t += 1000 / 60) {
    const frame = allocateFrame(t, lastAt, false, FRAME_MIN_MS);
    if (frame.draw) {
      draws += 1;
      lastAt = frame.nextAt;
    } else {
      skips += 1;
    }
  }
  assert.ok(draws >= 29 && draws <= 31, `1 秒应约 30 帧，实际 ${draws}`);
  assert.ok(skips >= 29, `应跳过约一半的 60Hz 帧，实际 ${skips}`);
});

test('clamp：边界与反向区间', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(clamp(0.4, 0, 1), 0.4);
});