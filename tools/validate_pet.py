#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""执行清单第 12 条：宠物包独立校验器。
直接复用客户端的 src/shared/pet-schema.js，保证「校验通过 = 客户端能加载」。
用法：
  python tools/validate_pet.py <目录或.mrpet文件>
  python tools/validate_pet.py --json <目录>
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEMA = os.path.join(ROOT, "src", "shared", "pet-schema.js")

PROBE = r"""
const S = require(process.argv[2]);
const file = process.argv[3];
const r = S.loadManifestFile(file);
console.log(JSON.stringify(r));
"""


def check_js_files(folder):
    """包内禁止 JS（声明式包不上传代码）。返回错误列表。"""
    errors = []
    for dirpath, _, filenames in os.walk(folder):
        for fn in filenames:
            if fn.lower().endswith(('.js', '.mjs', '.cjs')):
                errors.append('包内禁止 JS 代码文件：' + os.path.relpath(os.path.join(dirpath, fn), folder))
    return errors


def validate(folder):
    manifest = os.path.join(folder, 'manifest.json')
    if not os.path.isfile(manifest):
        return {'ok': False, 'errors': ['缺少 manifest.json'], 'warnings': []}
    probe = os.path.join(ROOT, 'tools', '_validate_pet_probe.js')
    with open(probe, 'w', encoding='utf-8') as f:
        f.write(PROBE)
    try:
        r = subprocess.run(['node', probe, SCHEMA, manifest],
                           cwd=ROOT, capture_output=True, text=True, encoding='utf-8')
        if r.returncode != 0 or not r.stdout.strip():
            return {'ok': False, 'errors': ['校验器执行失败：' + (r.stderr.strip() or 'no output')],
                    'warnings': []}
        result = json.loads(r.stdout.strip().split('\n')[-1])
    finally:
        if os.path.exists(probe):
            os.remove(probe)
    result.setdefault('warnings', [])
    js_errors = check_js_files(folder)
    if js_errors:
        result['ok'] = False
        result['errors'] = list(result.get('errors', [])) + js_errors
    return result


def main(argv):
    as_json = '--json' in argv
    args = [a for a in argv if a != '--json']
    if not args:
        print('用法：python tools/validate_pet.py [--json] <目录或.mrpet文件>')
        return 2
    target = args[0]
    tmp = None
    try:
        if os.path.isdir(target):
            folder = target
        elif target.lower().endswith('.mrpet') and zipfile.is_zipfile(target):
            tmp = tempfile.mkdtemp(prefix='mrpet-validate-')
            with zipfile.ZipFile(target) as z:
                bad = [n for n in z.namelist() if n.startswith('/') or '..' in n.split('/')]
                if bad:
                    print('校验失败：包内有非法路径：' + ', '.join(bad[:5]))
                    return 1
                z.extractall(tmp)
            folder = tmp
        else:
            print('目标不存在或不是宠物包目录/.mrpet：' + target)
            return 2
        result = validate(folder)
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)

    if as_json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        if result.get('ok'):
            print('✅ 校验通过')
            m = result.get('manifest', {})
            print('   包：%s（%s）' % (m.get('id'), m.get('version')))
            print('   schemaVersion：%s' % m.get('schemaVersion'))
            if result.get('migratedFrom'):
                print('   已从 schemaVersion %s 迁移' % result['migratedFrom'])
        else:
            print('❌ 校验失败：')
            for e in result.get('errors', []):
                print('   - ' + e)
        for w in result.get('warnings', []):
            print('⚠ ' + w)
    return 0 if result.get('ok') else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
