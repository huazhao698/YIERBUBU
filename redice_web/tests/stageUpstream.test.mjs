// v1.35.0-dev 舞台回补上游模块的 Node 单元测试（node --test redice_web/tests/stageUpstream.test.mjs）。
// 用 esbuild 把 TS 模块打包成临时 ESM 再导入，直接验证上游回补后的纯逻辑。
import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'vendor', 'redice', 'src');

globalThis.Path2D = globalThis.Path2D || class Path2DStub {
  ellipse() {} moveTo() {} lineTo() {} curveTo() {} bezierCurveTo() {} quadraticCurveTo() {}
  rect() {} roundRect() {} arcTo() {} arc() {} addPath() {} closePath() {}
};

async function load(rel) {
  const out = path.join(os.tmpdir(), `bubu-stage-${path.basename(rel)}-${process.pid}-${Date.now()}.mjs`);
  await esbuild.build({
    entryPoints: [path.join(SRC, rel)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: out,
    logLevel: 'silent',
  });
  try {
    return await import(pathToFileURL(out).href);
  } finally {
    fs.unlinkSync(out);
  }
}

const hs = await load('headStackMotion.ts');
const acc = await load('accessories.ts');
const mm = await load('musicMotion.ts');

test('叠叠乐时间轴：总时长 4400ms，两种角色起跳/落地时刻有限且不同', () => {
  assert.equal(hs.headStackDurationMs, 4400);
  assert.equal(hs.headphoneFlightMs, 300);
  assert.equal(hs.earPodsFallMs, 460);
  for (const who of ['一二', '布布']) {
    assert.equal(typeof hs.stackStartMs(who), 'number');
    assert.equal(typeof hs.earPodsContactMs(who), 'number');
    const start = hs.stackStartMs(who);
    const next = hs.headStackNextBeatIn(who, 0);
    assert.ok(Number.isFinite(next));
    for (let ms = -200; ms <= hs.headStackDurationMs + 400; ms += 37) {
      const pose = hs.headStackPoseAt(who, ms);
      for (const key of ['swatMs', 'impactMs', 'jump', 'grip', 'peek', 'squat', 'blink']) {
        assert.ok(Number.isFinite(pose[key]), `${who}@${ms} ${key}=${pose[key]}`);
      }
      assert.ok(pose.grip >= 0 && pose.grip <= 1.0001, 'grip 范围');
      assert.ok(pose.hearts.amount >= 0 && pose.hearts.amount <= 1.0001, 'hearts 范围');
      assert.ok(Number.isFinite(pose.hearts.frame));
    }
    assert.ok(Number.isFinite(start));
  }
});

test('叠叠乐退场：elapsed<=0 返回原姿态，超时返回 null，数值全程有限', () => {
  const from = hs.headStackPoseAt('一二', 2000);
  assert.equal(hs.headStackExitPoseAt(from, 0), from);
  for (let e = 1; e <= 2000; e += 29) {
    const pose = hs.headStackExitPoseAt(from, e);
    if (pose === null) break;
    for (const key of ['jump', 'grip', 'peek', 'squat', 'blink']) {
      assert.ok(Number.isFinite(pose[key]), `exit@${e} ${key}`);
    }
  }
  assert.equal(hs.headStackExitPoseAt(from, 5000), null);
});

test('配饰色表：BearPods Max 6 色 / 北海巨熊 4 色，默认色按角色区分', () => {
  assert.equal(acc.AIRPODS_MAX_COLORS.length, 6);
  assert.equal(acc.BEIHAI_BEAR_COLORS.length, 4);
  assert.equal(acc.EARPODS_MODEL_ID, 'earPods');
  assert.equal(acc.BEIHAI_BEAR_MODEL_ID, 'beihaiBear');
  const bubu = acc.defaultAirPodsMaxColorFor('布布');
  const yier = acc.defaultAirPodsMaxColorFor('一二');
  assert.ok(acc.isAirPodsMaxColor(bubu));
  assert.ok(acc.isAirPodsMaxColor(yier));
  assert.notEqual(bubu, yier);
  assert.equal(acc.resolveAirPodsMaxColor('布布', 'nonexistent'), bubu);
  assert.ok(acc.AIRPODS_MAX_COLORS.some((c) => c.id === acc.resolveAirPodsMaxColor('一二', 'blue')));
  assert.ok(acc.BEIHAI_BEAR_COLORS.some((c) => c.id === acc.resolveBeihaiBearColor('布布', null)));
  const list = acc.builtinAccessoriesFor('一二');
  assert.ok(Array.isArray(list) && list.length === 1);
  assert.equal(list[0].models.length, 3);
  assert.equal(list[0].variants.length, 6);
});

test('听歌律动：musicPose 有限且 amount=0 归零；MusicMotion 淡入淡出有界', () => {
  const zero = mm.musicPose('一二', 1.23, 0, 0, 0, 0);
  for (const key of ['amount', 'tilt', 'bob', 'lean', 'x', 'y', 'lid']) {
    assert.ok(Number.isFinite(zero[key]), key);
  }
  assert.ok(zero.amount >= 0 && zero.amount <= 1.0001);
  for (const who of ['一二', '布布']) {
    for (let s = 0; s <= 16; s += 0.37) {
      const p = mm.musicPose(who, s, 1, 0.5, 0.3, 0);
      for (const key of ['amount', 'tilt', 'bob', 'lean', 'x', 'y', 'lid']) {
        assert.ok(Number.isFinite(p[key]), `${who}@${s} ${key}`);
      }
    }
  }
  const m = new mm.MusicMotion();
  assert.equal(m.active, false);
  assert.equal(m.amount(1000), 0);
  assert.equal(m.transitionDelay(true, 1000), 800);
  m.setActive(true, 1000);
  assert.equal(m.active, true);
  assert.ok(m.amount(1000) < 0.01);
  assert.ok(m.amount(1600) > 0.99);
  m.setActive(false, 2000);
  assert.ok(m.amount(2000) > 0.99);
  assert.ok(m.amount(2280) < 0.01);
  assert.ok(m.seconds(3000) >= 1.99);
  m.reset();
  assert.equal(m.active, false);
  assert.equal(m.amount(5000), 0);
});

const hpMod = await load('headphoneState.ts');
const rcMod = await load('renderCadence.ts');

test('v1.36 耳机状态机：戴上→常驻→换型号先摘后戴→退出排队摘完', () => {
  const hp = new hpMod.HeadphoneController();
  hp.initFromPreference(true, 0, false, null, 'bearPodsMax');
  assert.equal(hp.phase, 'puttingOn');
  let r = hp.advance(500);
  assert.equal(r.changed, false);
  assert.ok(hp.progress > 0 && hp.progress < 1);
  r = hp.advance(1900);
  assert.equal(r.changed, true);
  assert.equal(hp.phase, 'wearing');
  assert.equal(hp.frameState().kind, 'wearing');
  assert.equal(hp.isVisiblyWorn(), true);

  // 换型号：旧型号先摘下，摘完之前保持旧外观，之后自动戴新型号。
  hp.configuredModel = 'earPods';
  hp.setDesired(true, 2000, false);
  assert.equal(hp.phase, 'takingOff');
  assert.equal(hp.frameState().model, undefined);
  r = hp.advance(2000 + hpMod.HEADPHONE_TAKE_OFF_MS + 10);
  assert.equal(r.changed, true);
  assert.equal(hp.phase, 'off');
  // 主循环在摘完后走 onBlockerFinished，自动按新配置戴回。
  assert.equal(hp.onBlockerFinished(2000 + hpMod.HEADPHONE_TAKE_OFF_MS + 20, false), true);
  assert.equal(hp.phase, 'puttingOn');
  assert.equal(hp.frameState().model, 'earPods');
  r = hp.advance(2000 + hpMod.HEADPHONE_TAKE_OFF_MS + hpMod.EARPODS_PUT_ON_MS + 40);
  assert.equal(hp.phase, 'wearing');
  assert.equal(hp.frameState().model, 'earPods');

  // 退出：要求摘完再退，requestTakeOffFor 返回 true 并把 exit 作为 readyAction 交回。
  const exitReq = hp.requestTakeOffFor({ kind: 'exit' }, 10000);
  assert.equal(exitReq, true);
  r = hp.advance(10000 + hpMod.EARPODS_TAKE_OFF_MS + 50);
  assert.equal(r.changed, true);
  assert.deepEqual(r.readyAction, { kind: 'exit' });
  assert.equal(hp.phase, 'off');
});

test('v1.36 耳机状态机：需摘耳机动作可取消自动待机 / 叠叠乐由同伴拍飞不先摘', () => {
  const hp = new hpMod.HeadphoneController();
  hp.initFromPreference(true, 0, false, null, 'bearPodsMax');
  hp.advance(2000);
  assert.equal(hp.phase, 'wearing');
  assert.equal(hp.requestTakeOffFor({ kind: 'idle', idleKind: 'headStack', manual: false }, 2100), false);
  assert.equal(hp.phase, 'wearing');
  assert.equal(hp.requestTakeOffFor({ kind: 'idle', idleKind: 'sleep', manual: false }, 2200), true);
  assert.equal(hp.phase, 'takingOff');
  assert.equal(hp.cancelAutoPending(2300), true);
  assert.equal(hp.pending, null);
  const r = hp.advance(2200 + hpMod.HEADPHONE_TAKE_OFF_MS + 10);
  assert.equal(r.readyAction, null);
  // 取消后在 23% 进度处反向戴回，1.5 秒内回到 wearing。
  assert.ok(['puttingOn', 'wearing'].includes(hp.phase));
  hp.advance(2300 + hpMod.HEADPHONE_PUT_ON_MS + 50);
  assert.equal(hp.phase, 'wearing');
  assert.equal(hpMod.actionRequiresHeadphonesOff('headStack'), true);
  assert.equal(hpMod.actionRequiresHeadphonesOff('yoga'), false);
  assert.equal(hpMod.actionRequiresHeadphonesOff('sleep'), true);
});

test('v1.36 渲染节奏：60/30 fps 闸门、新输入立即放行、省电与睡眠间隔', () => {
  const c = new rcMod.MotionCadence();
  assert.equal(c.due(0, false), true);
  assert.equal(c.due(8, false), false);
  assert.equal(c.due(16.7, false), true);
  c.input();
  assert.equal(c.due(18, false), true);
  c.reset();
  assert.equal(c.due(100, true), true);
  assert.equal(c.due(116, true), false);
  assert.equal(c.due(134, true), true);
  assert.equal(rcMod.idleInterval(67, false, false), 67);
  assert.equal(rcMod.idleInterval(67, false, true), 67);
  assert.equal(rcMod.idleInterval(67, true, false), 67);
  assert.equal(rcMod.idleInterval(67, true, true), 125);
});

const colaMod = await load('cola.ts');
const cookieMod = await load('cookie.ts');
const switchPosesMod = await load('switchPoses.ts');

test('v1.37 喝可乐：时长 6860ms、姿态字段全程有限、吸吮与退场有界', () => {
  assert.equal(colaMod.colaEnterMs, 1100);
  assert.equal(colaMod.colaDurationMs, 6860);
  let maxSuck = 0;
  for (let ms = 0; ms <= colaMod.colaDurationMs + 400; ms += 23) {
    const p = colaMod.colaPoseAt(ms);
    for (const key of ['armReach', 'canLift', 'suck', 'blink', 'mouthLatch', 'browAlpha']) {
      assert.ok(Number.isFinite(p[key]), `cola@${ms} ${key}=${p[key]}`);
    }
    for (const key of ['armReach', 'canLift', 'suck', 'blink', 'mouthLatch', 'browAlpha']) {
      assert.ok(p[key] >= -0.001 && p[key] <= 1.001, `cola@${ms} ${key} 越界=${p[key]}`);
    }
    maxSuck = Math.max(maxSuck, p.suck);
  }
  assert.ok(maxSuck > 0.8, '喝可乐应有明显吸吮');
  const from = colaMod.colaPoseAt(3000);
  assert.deepEqual(colaMod.colaExitPoseAt(0, from), from);
  for (let e = 1; e <= 780; e += 37) {
    const p = colaMod.colaExitPoseAt(e, from);
    if (p === null) break;
    for (const key of ['armReach', 'canLift', 'suck', 'mouthLatch']) {
      assert.ok(Number.isFinite(p[key]), `colaExit@${e} ${key}`);
    }
  }
  assert.equal(colaMod.colaExitPoseAt(2000, from), null);
  assert.equal(hpMod.actionRequiresHeadphonesOff('cola'), false, '戴耳机也可以喝可乐');
});

test('v1.37 吃饼干：时长 5930ms、姿态全程有限、咀嚼步进与退场有界', () => {
  assert.equal(cookieMod.cookieEnterMs, 1450);
  assert.equal(cookieMod.cookieDurationMs, 5930);
  let maxChew = 0;
  const chewSteps = new Set();
  for (let ms = 0; ms <= cookieMod.cookieDurationMs + 400; ms += 29) {
    const p = cookieMod.cookiePoseAt(ms);
    for (const key of ['armReach', 'cookieLift', 'bringToMouth', 'biteOpen', 'mouthLatch', 'crumbAlpha', 'earLift', 'cheekPuff', 'blink', 'headNod', 'cookieTilt']) {
      assert.ok(Number.isFinite(p[key]), `cookie@${ms} ${key}=${p[key]}`);
    }
    for (const key of ['armReach', 'cookieLift', 'bringToMouth', 'biteOpen', 'mouthLatch', 'crumbAlpha', 'blink']) {
      assert.ok(p[key] >= -0.001 && p[key] <= 1.001, `cookie@${ms} ${key} 越界=${p[key]}`);
    }
    assert.ok(Number.isInteger(p.chewStep) && p.chewStep >= 0, 'chewStep 为非负整数');
    assert.equal(typeof p.bitten, 'boolean');
    maxChew = Math.max(maxChew, p.chewStep);
    chewSteps.add(p.chewStep);
  }
  assert.equal(maxChew, 3, '4 帧咀嚼节拍 0..3');
  assert.equal(chewSteps.size, 4, '应覆盖 4 帧咀嚼步进');
  const from = cookieMod.cookiePoseAt(3000);
  assert.deepEqual(cookieMod.cookieExitPoseAt(0, from), from);
  for (let e = 1; e <= 720; e += 31) {
    const p = cookieMod.cookieExitPoseAt(e, from);
    if (p === null) break;
    for (const key of ['armReach', 'cookieLift', 'bringToMouth', 'mouthLatch', 'crumbAlpha']) {
      assert.ok(Number.isFinite(p[key]), `cookieExit@${e} ${key}`);
    }
  }
  assert.equal(cookieMod.cookieExitPoseAt(2000, from), null);
  assert.equal(hpMod.actionRequiresHeadphonesOff('cookie'), false, '戴耳机也可以吃饼干');
});
test('v1.37.1 换班交接：七组矢量姿态序列（两跳/击掌/走路/离场）可解析且有界', () => {
  for (const name of ['yierHop', 'bubuHop', 'handoff', 'yierWalk', 'bubuWalk', 'yierLeave', 'bubuLeave']) {
    const seq = switchPosesMod[name];
    assert.ok(seq && typeof seq.get === 'function', `${name} 应为姿态序列`);
    assert.ok(seq.length >= 6, `${name} 帧数过少: ${seq.length}`);
    for (const index of [0, Math.floor(seq.length / 2), seq.length - 1]) {
      const pose = seq.get(index);
      assert.ok(pose && pose.outline, `${name}#${index} 缺少轮廓路径`);
      assert.ok(Number.isFinite(pose.shadeY ?? 0));
    }
  }
  assert.ok(switchPosesMod.handoff.length >= 12, '击掌交接序列太短');
  assert.ok(switchPosesMod.yierLeave.length >= 8 && switchPosesMod.bubuLeave.length >= 8);
});
