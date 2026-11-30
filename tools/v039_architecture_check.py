#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""执行清单第 8~10 条回归：打断规则数据化 / schemaVersion 迁移 / AnimationSource。"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
passed = 0
failed = []


def check(label, cond):
    global passed
    if cond:
        passed += 1
    else:
        failed.append(label)


def read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


def run_node(code):
    probe = os.path.join(ROOT, "tools", "_arch_probe.js")
    with open(probe, "w", encoding="utf-8") as f:
        f.write(code)
    try:
        r = subprocess.run(["node", probe], cwd=ROOT,
                           capture_output=True, text=True, encoding="utf-8")
        return r.stdout.strip(), r.stderr.strip(), r.returncode
    finally:
        if os.path.exists(probe):
            os.remove(probe)


# --- 第 8 条：打断规则 JSON ---
rules = json.loads(read("src/shared/interrupt-rules.json"))
check("A1: JSON 有 priority/order/interrupt", all(k in rules for k in ["priority", "order", "interrupt"]))
check("A2: 优先级值与旧版一致", rules["priority"] == {
    "destroy": 100, "interaction": 90, "keyboard": 80, "mouse": 60, "auto": 40, "sleep": 30, "idle": 10})
check("A3: 打字打断舔毛/睡眠", set(rules["interrupt"]["typing"]) >= {"groom", "sleep"})
check("A4: 拖动打断一切", rules["interrupt"]["drag"] == ["*"])

out, err, rc = run_node("""
const E = require('../src/shared/event-types');
console.log(JSON.stringify({
  p: E.PRIORITY, r: E.RULES.version,
  ci1: E.canInterrupt('typing','groom'),
  ci2: E.canInterrupt('typing','pet'),
  ci3: E.canInterrupt('drag','sleep'),
  ci4: E.canInterrupt('idle','sleep'),
  hasDemo: E.TYPE.DEMO === 'runtime.demo'
}));
""")
d = json.loads(out)
check("A5: Node 侧读到 JSON 规则", d["r"] == 1 and d["p"]["keyboard"] == 80)
check("A6: 打字可打断舔毛", d["ci1"] is True)
check("A7: 打字不可打断摸头", d["ci2"] is False)
check("A8: 拖动打断一切", d["ci3"] is True)
check("A9: 低优先级不可打断高优先级", d["ci4"] is False)
check("A10: demo 事件类型存在", d["hasDemo"] is True)

# --- 第 9 条：schemaVersion 迁移 ---
out, err, rc = run_node("""
const S = require('../src/shared/pet-schema');
const base = {
  manifestVersion: 1, id: 'thirdparty.cat.demo',
  name: {'zh-CN':'演示'}, version: '1.0.0', author: 'tester', species: 'cat',
  runtime: {adapter:'cat', minVersion:'0.3.0'},
  appearance: {type:'svg'},
  animations: {idle:{type:'native'}},
  capabilities: ['keyboard.activity']
};
const old = S.validateManifest(Object.assign({}, base));
const v1 = S.validateManifest(Object.assign({}, base, {schemaVersion:1}));
const v2 = S.validateManifest(Object.assign({}, base, {schemaVersion:2}));
const v9 = S.validateManifest(Object.assign({}, base, {schemaVersion:9}));
const bad = S.migrateManifest({schemaVersion:'x'});
console.log(JSON.stringify({
  cur: S.CURRENT_SCHEMA_VERSION,
  oldOk: old.ok, oldMigrated: old.migratedFrom,
  v1Ok: v1.ok, v1Schema: v1.manifest && v1.manifest.schemaVersion,
  v2Ok: v2.ok, v2Schema: v2.manifest && v2.manifest.schemaVersion,
  v9Ok: v9.ok, v9Err: v9.errors && v9.errors[0],
  badOk: bad.ok
}));
""")
d = json.loads(out)
check("B1: 当前版本 2", d["cur"] == 2)
check("B2: 老包缺省按 1 校验通过", d["oldOk"] is True and d["oldMigrated"] == 1)
check("B3: schemaVersion 1 通过并升级", d["v1Ok"] is True and d["v1Schema"] == 2)
check("B4: schemaVersion 2 通过", d["v2Ok"] is True and d["v2Schema"] == 2)
check("B5: 非法版本被拒", d["v9Ok"] is False and "schemaVersion" in d["v9Err"])
check("B6: 非数字版本被拒", d["badOk"] is False)

# --- 第 10 条：AnimationSource ---
out, err, rc = run_node("""
global.window = globalThis;
require('../src/renderer/core/animation-source');
const A = globalThis.MRRAnimation;
const calls = [];
const pose = {
  sleep: () => calls.push('sleep'), wake: () => calls.push('wake'),
  happy: (on) => calls.push('happy:' + on), groom: () => calls.push('groom'),
  shake: () => calls.push('shake'), state: () => ({idleMs: 42})
};
const adapter = {update: () => calls.push('update')};
const src = A.createSource('svg', adapter, pose);
src.load({});
src.play('sleep'); src.play('happy'); src.stop('sleep'); src.stop();
src.update(16, 1000);
const st = src.getState();
let threw = false; try { A.createSource('live2d'); } catch(e) { threw = true; }
console.log(JSON.stringify({calls, st, threw,
  iface: ['load','play','stop','update','getState','destroy'].every(k => typeof src[k] === 'function'),
  states: A.STATES}));
""")
d = json.loads(out)
check("C1: 接口六方法齐全", d["iface"] is True)
check("C2: play sleep 调 pose", "sleep" in d["calls"])
check("C3: stop sleep 调 wake", "wake" in d["calls"])
check("C4: stop all 恢复 happy", "happy:false" in d["calls"])
check("C5: update 转发 adapter", "update" in d["calls"])
check("C6: getState 带 sourceType", d["st"].get("sourceType") == "svg-frame-sequence")
check("C7: 未知类型抛错", d["threw"] is True)
check("C8: 状态名覆盖四态+舔毛+甩毛", all(k in d["states"] for k in ["idle", "typing", "sleep", "happy", "groom", "shake"]))

# --- 接线检查 ---
et = read("src/shared/event-types.js")
ps = read("src/shared/pet-schema.js")
host = read("src/renderer/core/pet-host.js")
idx = read("index.html")
check("D1: event-types 读 JSON", "require('./interrupt-rules.json')" in et and "interrupt-rules.json" in et)
check("D2: 行为层有 canInterrupt", "function canInterrupt" in et and "return { TYPE, PRIORITY" in et)
check("D3: 保留 PRIORITY 回退", "PRIORITY_FALLBACK" in et)
check("D4: schema 用 migrate", "migrateManifest(input)" in ps and "migratedFrom" in ps)
check("D5: 调度器走接口", "this.animationSource" in host and "src.update(dt, now)" in host)
check("D6: index 加载接口", "animation-source.js" in idx)

print("第 8~10 条（打断数据/schema迁移/动画接口）：%d 项通过，%d 项失败" % (passed, len(failed)))
for f in failed:
    print("  FAIL:", f)
sys.exit(1 if failed else 0)
