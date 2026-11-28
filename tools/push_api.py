# -*- coding: utf-8 -*-
"""通过 GitHub Git Data API 推送本地提交（本机 git 直连 github.com 持续 TLS 失败时的替代通道）。
用法: python tools/push_api.py [--base <远端已有的本地commit短sha>]
默认从远端 main 当前位置对应到本地提交的等价点开始重放；若远端历史与本地不同源
（此前经 API 重建过），用 --base 指定「远端 tip 内容等价于本地哪个提交」。
原理: 从基底起按本地提交链逐个用 blobs/trees/commits API 重建提交，最后更新 refs/heads/main。
"""
import base64
import json
import subprocess
import sys
import urllib.error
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
        with urllib.request.urlopen(req, timeout=60) as r:
            body = r.read().decode()
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        print(f'HTTP {e.code} {method} {path}:', e.read().decode()[:500])
        raise


def git(*args):
    return subprocess.run(['git'] + list(args), capture_output=True, check=True).stdout


def main():
    base_local = None
    if '--base' in sys.argv:
        base_local = git('rev-parse', sys.argv[sys.argv.index('--base') + 1]).decode().strip()
    remote = api('GET', 'git/ref/heads/main')
    remote_sha = remote['object']['sha']

    tip = git('rev-parse', 'main').decode().strip()
    if not base_local:
        # 远端 tip 若在本地历史里，直接线性重放
        try:
            git('cat-file', '-e', remote_sha + '^{commit}')
            base_local = remote_sha
        except subprocess.CalledProcessError:
            raise SystemExit('远端 tip 不在本地历史里，请用 --base 指定等价的本地提交')
        base_commit = remote_sha
        base_tree = api('GET', f'git/commits/{base_commit}')['tree']['sha']
    else:
        # 指定了基底：基底提交应已存在于远端（或内容等价），树从远端 tip 拿
        base_commit = remote_sha
        base_tree = api('GET', f'git/commits/{base_commit}')['tree']['sha']

    chain = []
    cur = tip
    while cur != base_local:
        parents = git('log', '-1', '--format=%P', cur).decode().split()
        if len(parents) != 1:
            raise SystemExit(f'{cur} 不是单亲提交，走不了线性链')
        chain.append(cur)
        cur = parents[0]
        if not cur:
            raise SystemExit('走到根都没撞上基底，两边历史对不上')
    chain.reverse()
    print(f'待推送 {len(chain)} 个提交:', ' '.join(c[:7] for c in chain))

    parent = base_commit
    ptree = base_tree
    for c in chain:
        raw = git('diff-tree', '-r', '--no-renames', '--no-commit-id', '-z', c + '^', c).decode('utf-8', 'replace')
        items = raw.split('\0')
        changes = []
        i = 0
        while i + 1 < len(items) and items[i]:
            meta, path = items[i], items[i + 1]
            i += 2
            parts = meta[1:].split(' ')      # mode1 mode2 sha1 sha2 status
            mode2, newsha, status = parts[1], parts[3], parts[4]
            if status == 'D':                # 删除
                changes.append({'path': path, 'mode': '100644', 'type': 'blob', 'sha': None})
                continue
            content = git('cat-file', 'blob', newsha)
            blob = api('POST', 'git/blobs', {'content': base64.b64encode(content).decode(), 'encoding': 'base64'})
            changes.append({'path': path, 'mode': mode2 or '100644', 'type': 'blob', 'sha': blob['sha']})
        tree = api('POST', 'git/trees', {'base_tree': ptree, 'tree': changes})
        msg = git('log', '-1', '--format=%B', c).decode('utf-8')
        commit = api('POST', 'git/commits', {'message': msg, 'tree': tree['sha'], 'parents': [parent]})
        head = (msg.strip().splitlines() or [''])[0][:50]
        print(f"  {c[:7]} -> {commit['sha'][:7]}  ({len(changes)} 个文件) {head}")
        parent = commit['sha']
        ptree = tree['sha']

    api('PATCH', 'git/refs/heads/main', {'sha': parent, 'force': True})
    print('远端 main 已更新到', parent[:7])


if __name__ == '__main__':
    main()
