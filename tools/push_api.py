# -*- coding: utf-8 -*-
"""通过 GitHub Git Data API 推送本地提交（本机 git 直连 github.com 持续 TLS 失败时的替代通道）。
用法: python tools/push_api.py
原理: 从远端 main 当前位置起，按本地提交链逐个用 blobs/trees/commits API 重建提交，
      最后一次性更新 refs/heads/main。只上传每个提交新增/修改的 blob。
"""
import base64
import json
import subprocess
import sys
import urllib.request

REPO = '071721/maorongrong'


def cred():
    out = subprocess.run(
        ['git', 'credential', 'fill'],
        input='protocol=https\nhost=github.com\n\n',
        capture_output=True, text=True).stdout
    for line in out.splitlines():
        if line.startswith('password='):
            return line.split('=', 1)[1]
    raise SystemExit('拿不到 GitHub token')


TOKEN = cred()


def api(method, path, payload=None):
    url = f'https://api.github.com/repos/{REPO}/{path}'
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        'User-Agent': 'maorongrong-push',
        'Accept': 'application/vnd.github+json',
        'Authorization': 'Bearer ' + TOKEN,
        'Content-Type': 'application/json',
    })
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read().decode()
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        print(f'HTTP {e.code} {method} {path}:', e.read().decode()[:500])
        raise


def git(*args):
    return subprocess.run(['git'] + list(args), capture_output=True, check=True).stdout


def main():
    remote = api('GET', 'git/ref/heads/main')
    base_sha = remote['object']['sha']
    print('远端 main =', base_sha)

    # 本地提交链（ oldest -> newest ），从 base_sha 走到 main
    tip = git('rev-parse', 'main').decode().strip()
    chain = []
    cur = tip
    while cur != base_sha:
        parents = git('log', '-1', '--format=%P', cur).decode().split()
        if len(parents) != 1:
            raise SystemExit(f'{cur} 不是单亲提交，走不了线性链')
        chain.append(cur)
        cur = parents[0]
        if not cur:
            raise SystemExit('走到根都没撞上远端 tip，两边历史分叉了')
    chain.reverse()
    print(f'待推送 {len(chain)} 个提交:', ' '.join(c[:7] for c in chain))

    parent = base_sha
    parent_tree = api('GET', f'git/commits/{parent}')['tree']['sha']

    for c in chain:
        # 该提交相对父提交的变化（-z: 原样路径，不怕中文）
        raw = git('diff-tree', '-r', '--no-renames', '--no-commit-id', '-z', parent, c).decode('utf-8', 'replace')
        items = raw.split('\0')
        changes = []
        i = 0
        while i + 1 < len(items) and items[i]:
            mode, typ, _oldsha, newsha, path = items[i], items[i+1], items[i+2], items[i+3], items[i+4]
            i += 5
            if typ != 'blob':
                continue
            if newsha == '0' * 40:                       # 删除
                changes.append({'path': path, 'mode': '100644', 'type': 'blob', 'sha': None})
                continue
            content = git('cat-file', 'blob', newsha)
            enc = 'base64'
            payload = {'content': base64.b64encode(content).decode(), 'encoding': enc}
            blob = api('POST', 'git/blobs', payload)
            changes.append({'path': path, 'mode': mode or '100644', 'type': 'blob', 'sha': blob['sha']})
        tree = api('POST', 'git/trees', {'base_tree': parent_tree, 'tree': changes})
        msg = git('log', '-1', '--format=%B', c).decode('utf-8')
        commit = api('POST', 'git/commits', {
            'message': msg, 'tree': tree['sha'], 'parents': [parent]
        })
        print(f"  {c[:7]} -> {commit['sha'][:7]}  ({len(changes)} 个文件) {msg.splitlines()[0][:50] if msg.strip() else ''}")
        parent = commit['sha']
        parent_tree = tree['sha']

    api('PATCH', 'git/refs/heads/main', {'sha': parent, 'force': False})
    print('main 已更新到', parent[:7])


if __name__ == '__main__':
    main()
