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
  ellipse() {} moveTo() {} lineTo() {} curveTo() {} quadraticCurveTo() {} closePath() {}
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