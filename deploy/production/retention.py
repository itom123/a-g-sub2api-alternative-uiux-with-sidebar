#!/usr/bin/env python3
"""Retire proven, unreferenced deployment copies while holding deployment locks.

Current frontend contents, application data, configuration, ordinary backups and
unknown/unfinished canaries are never cleanup candidates. Dry run is the default.
"""
import argparse
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import time
import uuid

sys.dont_write_bytecode = True
SHA = re.compile(r'[0-9a-f]{40}')
CANARY = re.compile(r'[0-9a-f]{12}-[0-9a-f]{32}')
ATTEMPT = re.compile(r'[0-9]{8}T[0-9]{6}Z-[0-9a-f]{32}')
TERMINAL = {'committed', 'rolled_back', 'aborted_untouched', 'prepare_failed'}
DEFAULT_KEEP = 3
MIN_AGE = 3600
# A failed trial can be looked at for a day; it holds a copy of the customer database.
FAILED_AGE = 86400
INTERVAL = 86400


class Failure(RuntimeError):
    pass


def require(ok, reason):
    if not ok:
        raise Failure(reason)


def ordinary_directory(path):
    path = Path(path).absolute()
    require(path.is_dir() and not path.is_symlink() and path.resolve() == path,
            'linked-or-missing-managed-directory')
    return path


def read(path):
    path = Path(path)
    require(path.is_file() and not path.is_symlink() and path.stat().st_size <= 8 * 1024 * 1024,
            'invalid-retention-metadata')
    value = json.loads(path.read_text(encoding='utf-8'))
    require(isinstance(value, dict), 'invalid-retention-document')
    return value


def optional(path):
    try:
        return read(path)
    except (Failure, ValueError, OSError):
        return {}


def digest(path):
    with Path(path).open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def save(path, value):
    path = Path(path)
    ordinary_directory(path.parent)
    temporary = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    with temporary.open('x', encoding='utf-8') as output:
        os.chmod(temporary, 0o600)
        json.dump(value, output, sort_keys=True, indent=2)
        output.write('\n')
        output.flush()
        os.fsync(output.fileno())
    os.replace(temporary, path)
    sync(path.parent)


def sync(path):
    if os.name != 'nt':
        fd = os.open(path, os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


@contextlib.contextmanager
def lock(path):
    require(not Path(path).is_symlink(), 'linked-lock-file')
    with Path(path).open('a+b') as handle:
        if handle.tell() == 0:
            handle.write(b'0')
            handle.flush()
        try:
            if os.name == 'nt':
                import msvcrt
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise Failure('deployment-lock-busy') from None
        try:
            yield
        finally:
            if os.name == 'nt':
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


def roots(app):
    app = ordinary_directory(app)
    return {'package': app / 'auto-deploy/packages',
            'canary': app.parent / 'sub2api-auto-canaries',
            'attempt': app / 'deploy-controller/attempts',
            'frontend': app / 'frontend/releases'}


def child(path, parent, pattern=None):
    parent = ordinary_directory(parent)
    path = Path(path).absolute()
    require(path.parent == parent and path != parent and not path.is_symlink()
            and path.is_dir() and path.resolve() == path, 'unsafe-retirement-path')
    if pattern:
        require(pattern.fullmatch(path.name) is not None, 'unknown-retirement-name')
    return path


def snapshot(app):
    state = app / 'auto-deploy'
    require(not os.path.lexists(app / 'deploy-controller/active.json'), 'deployment-active')
    installed = read(state / 'installed.json')
    operation = read(state / 'operation.json')
    commit = installed.get('source_commit', '')
    require(SHA.fullmatch(commit) is not None and operation.get('phase') == 'committed'
            and operation.get('sha') == commit, 'deployment-not-settled')
    tools = state / 'current'
    pointer = app / 'frontend/current'
    require(tools.is_symlink() and pointer.is_symlink(), 'missing-live-pointer')
    require(tools.resolve(strict=True) == state / 'packages' / commit / 'payload/tools',
            'installed-tooling-pointer-drift')
    require(os.readlink(pointer) == installed.get('frontend_pointer'), 'installed-frontend-pointer-drift')
    require(digest(app / 'bin/sub2api') == installed.get('binary_sha256'), 'installed-binary-drift')
    return {'commit': commit, 'installed': digest(state / 'installed.json'),
            'operation': digest(state / 'operation.json'), 'tools': os.readlink(tools),
            'frontend': os.readlink(pointer)}


def attempt_info(path, app):
    path = child(path, app / 'deploy-controller/attempts', ATTEMPT)
    state = read(path / 'state.json')
    if state.get('state') == 'aborted_untouched':
        return aborted_attempt(path, app)
    config, decision = read(path / 'config.json'), read(path / 'decision.json')
    require(config.get('app_root') == str(app) and config.get('fake') is False, 'foreign-attempt')
    # The controller decides a "rollback" and then records the state "rolled_back".
    expected = {'rolled_back': ('rollback', 'rolled_back')}.get(state.get('state'), (state.get('state'),))
    require(state.get('state') in TERMINAL and decision.get('decision') in expected, 'attempt-not-terminal')
    for key in ('new_build', 'old_build'):
        require(SHA.fullmatch(config.get(key, {}).get('commit', '')) is not None, 'invalid-attempt-build')
    return {'path': path, 'config': config, 'state': state['state']}


def aborted_attempt(path, app):
    """Prepared and closed again: a rehearsal, or a candidate the window had closed on.

    Nothing decided it, so it has no decision.json (a startup that was interrupted decides
    a rollback first). What proves it is that it never had an activation.
    """
    require(not os.path.lexists(path / 'activation.json'), 'aborted-attempt-was-activated')
    if os.path.lexists(path / 'decision.json'):
        require(read(path / 'decision.json').get('decision') == 'rollback', 'attempt-not-terminal')
    if os.path.lexists(path / 'config.json'):
        config = read(path / 'config.json')
        require(config.get('app_root') == str(app) and config.get('fake') is False, 'foreign-attempt')
    else:
        # recover_prepare.py closed a preparation that never got as far as its configuration.
        proof = read(path / 'incomplete-close.json')
        require(proof.get('attempt') == str(path) and proof.get('activated') is False, 'foreign-attempt')
        config = {'new_build': {'commit': proof.get('candidate_commit', '')},
                  'old_build': {'commit': proof.get('old_commit', '')}}
    for key in ('new_build', 'old_build'):
        require(SHA.fullmatch(config.get(key, {}).get('commit', '')) is not None, 'invalid-attempt-build')
    return {'path': path, 'config': config, 'state': 'aborted_untouched'}


def failed_canary(path, app):
    """A trial that failed before the controller was asked for anything."""
    path = child(path, app.parent / 'sub2api-auto-canaries', CANARY)
    failure, package = read(path / 'failure.json'), read(path / 'package.json')
    require(failure.get('status') == 'failed' and failure.get('activation_performed') is False, 'canary-failure-unproven')
    require(not any(os.path.lexists(path / name) for name in
                    ('prepare-invocation.json', 'prepare-receipt.json', 'activation-terminal.json')),
            'canary-reached-the-controller')
    commit = package.get('new_commit', '')
    require(SHA.fullmatch(commit) is not None and path.name.startswith(commit[:12] + '-'), 'foreign-canary')
    require(not any(path.rglob('postmaster.pid')), 'canary-postgres-pid-present')
    return path


def terminal_canary(path, app):
    path = child(path, app.parent / 'sub2api-auto-canaries', CANARY)
    result, receipt, package = read(path / 'canary-result.json'), read(path / 'prepare-receipt.json'), read(path / 'package.json')
    require(result.get('status') == 'passed' and result.get('cleanup_verified') is True
            and receipt.get('state') == 'prepared', 'canary-runtime-cleanup-unproven')
    commit = package.get('new_commit', '')
    require(SHA.fullmatch(commit) is not None and path.name.startswith(commit[:12] + '-'), 'foreign-canary')
    attempt = Path(receipt.get('attempt', ''))
    require(attempt.parent == app / 'deploy-controller/attempts' and ATTEMPT.fullmatch(attempt.name),
            'foreign-canary-attempt')
    if attempt.exists() or attempt.is_symlink():
        info = attempt_info(attempt, app)
        require(info['config']['new_build']['commit'] == commit, 'canary-attempt-build-mismatch')
    else:
        terminal = read(path / 'activation-terminal.json')
        require(terminal.get('state', {}).get('state') in TERMINAL
                and terminal.get('host_lock_held') is False and terminal.get('attempt') == str(attempt),
                'canary-terminal-state-unproven')
    require(not any(path.rglob('postmaster.pid')), 'canary-postgres-pid-present')
    return {'commit': commit, 'attempt': attempt}


def allocated_bytes(path):
    total = 0
    for directory, dirs, files in os.walk(path, followlinks=False):
        for name in dirs + files:
            st = (Path(directory) / name).lstat()
            total += getattr(st, 'st_blocks', 0) * 512 or st.st_size
    return total


def plan(app, now=None, keep=DEFAULT_KEEP, min_age=MIN_AGE):
    app = ordinary_directory(app)
    now = time.time() if now is None else now
    require(isinstance(keep, int) and keep >= 3 and min_age >= 0, 'invalid-retention-policy')
    identity = snapshot(app)
    managed = roots(app)
    for p in managed.values():
        ordinary_directory(p)
    installed = read(app / 'auto-deploy/installed.json')
    current = attempt_info(Path(installed['attempt']), app)
    require(current['state'] == 'committed'
            and current['config']['new_build']['commit'] == identity['commit'], 'current-attempt-drift')
    infos, skipped = [], []
    for path in managed['attempt'].iterdir():
        try:
            infos.append(attempt_info(path, app))
        except (Failure, ValueError, OSError):
            skipped.append({'kind': 'attempt', 'name': path.name, 'reason': 'unrecognized-or-unfinished'})
    committed = sorted((x for x in infos if x['state'] == 'committed' and x['path'] != current['path']),
                       key=lambda x: x['path'].name, reverse=True)
    retained = [current] + committed[:keep - 1]
    protected_attempts = {x['path'] for x in retained}
    protected_commits = {identity['commit']}
    protected_frontends = {Path(app / 'frontend/current').resolve(strict=True)}
    for info in retained:
        for key in ('new_build', 'old_build'):
            protected_commits.add(info['config'][key]['commit'])
        for key in ('new_frontend_target', 'old_frontend_pointer'):
            value = Path(info['config'][key])
            value = value if value.is_absolute() else app / 'frontend' / value
            protected_frontends.add(child(value, managed['frontend']))
    operation = read(app / 'auto-deploy/operation.json')
    operation_canary = Path(operation['canary_root']) if operation.get('canary_root') else None
    candidates = []

    def consider(kind, path, age=min_age):
        if now - path.stat().st_mtime < age:
            skipped.append({'kind': kind, 'name': path.name, 'reason': 'recent'})
            return
        st = path.stat()
        candidates.append({'kind': kind, 'name': path.name, 'path': str(path),
                           'device': st.st_dev, 'inode': st.st_ino, 'bytes': allocated_bytes(path)})

    # Trials first: an attempt is the proof that its trial is over, so it goes last. An
    # interruption between the two must not leave a database copy nobody recognizes.
    for path in managed['canary'].iterdir():
        try:
            if os.path.lexists(path / 'failure.json'):
                failed_canary(path, app)
                if path != operation_canary:
                    consider('canary', path, FAILED_AGE)
                continue
            canary = terminal_canary(path, app)
            if canary['attempt'] not in protected_attempts and path != operation_canary:
                consider('canary', path)
        except (Failure, ValueError, OSError):
            skipped.append({'kind': 'canary', 'name': path.name, 'reason': 'unrecognized-or-cleanup-unproven'})
    for info in infos:
        if info['path'] not in protected_attempts:
            consider('attempt', info['path'])
    for path in managed['package'].iterdir():
        try:
            child(path, managed['package'], SHA)
            manifest = read(path / 'payload/manifest.json')
            require(manifest.get('new_commit') == path.name, 'foreign-package')
            if path.name not in protected_commits:
                consider('package', path)
        except (Failure, ValueError, OSError):
            skipped.append({'kind': 'package', 'name': path.name, 'reason': 'unrecognized'})
    for path in managed['frontend'].iterdir():
        try:
            child(path, managed['frontend'], ATTEMPT)
            if path not in protected_frontends:
                consider('frontend', path)
        except (Failure, ValueError, OSError):
            skipped.append({'kind': 'frontend', 'name': path.name, 'reason': 'unrecognized'})
    require(snapshot(app) == identity, 'deployment-changed-during-planning')
    return {'source_commit': identity['commit'], 'snapshot': identity, 'keep_successful': keep,
            'protected_commits': sorted(protected_commits),
            'protected_attempts': sorted(str(p) for p in protected_attempts),
            'protected_frontends': sorted(str(p) for p in protected_frontends),
            'candidates': candidates, 'estimated_reclaimable_bytes': sum(c['bytes'] for c in candidates),
            'skipped': skipped}


def erase_trash(path, trash, identity):
    path = child(path, trash, re.compile(r'[0-9a-f]{32}'))
    st = path.stat()
    require((st.st_dev, st.st_ino) == (identity['device'], identity['inode']), 'retirement-inode-changed')
    # rmtree never follows directory symlinks. On production macOS use its
    # fd-based, symlink-attack-resistant implementation as an additional guard.
    require(os.name == 'nt' or shutil.rmtree.avoids_symlink_attacks, 'unsafe-rmtree-platform')
    shutil.rmtree(path)
    sync(trash)


def apply_plan(app, planned, retention):
    trash = retention / 'trash'
    trash.mkdir(mode=0o700, exist_ok=True)
    ordinary_directory(trash)
    pending = retention / 'pending.json'
    removed = []
    if pending.exists() or pending.is_symlink():
        previous = read(pending)
        old = child(Path(previous['trash']), trash, re.compile(r'[0-9a-f]{32}')) if Path(previous['trash']).exists() else None
        require(snapshot(app) == planned['snapshot'], 'deployment-changed-before-recovery')
        if old:
            erase_trash(old, trash, previous)
            removed.append({'kind': previous['kind'], 'name': previous['name'], 'bytes': previous['bytes'], 'recovered': True})
        pending.unlink()
        sync(retention)
    for candidate in planned['candidates']:
        require(snapshot(app) == planned['snapshot'], 'deployment-changed-before-retirement')
        path = child(Path(candidate['path']), roots(app)[candidate['kind']])
        st = path.stat()
        require((st.st_dev, st.st_ino) == (candidate['device'], candidate['inode']), 'retirement-inode-changed')
        target = trash / uuid.uuid4().hex
        require(target.parent.resolve() == trash and not os.path.lexists(target), 'unsafe-trash-target')
        record = dict(candidate, trash=str(target))
        save(pending, record)
        os.rename(path, target)
        sync(path.parent)
        sync(trash)
        erase_trash(target, trash, record)
        removed.append({k: candidate[k] for k in ('kind', 'name', 'bytes')})
        pending.unlink()
        sync(retention)
    require(snapshot(app) == planned['snapshot'], 'deployment-changed-after-retirement')
    return removed


def run(app, *, apply=False, force=False, poller_locked=False, now=None):
    app = ordinary_directory(app)
    state = ordinary_directory(app / 'auto-deploy')
    now = time.time() if now is None else now
    with contextlib.ExitStack() as stack:
        if not poller_locked:
            stack.enter_context(lock(state / 'poller.lock'))
        stack.enter_context(lock(app / 'deploy-controller/ownership.lock'))
        identity = snapshot(app)
        previous = optional(state / 'retention/status.json')
        if apply and not force and previous.get('state') == 'completed' and previous.get('source_commit') == identity['commit'] \
                and now - previous.get('completed_at', 0) < INTERVAL and not (state / 'retention/pending.json').exists():
            return {'state': 'not-due', 'source_commit': identity['commit']}
        planned = plan(app, now)
        if not apply:
            return dict(planned, state='dry-run', deletions_performed=False)
        retention = state / 'retention'
        retention.mkdir(mode=0o700, exist_ok=True)
        ordinary_directory(retention)
        before = shutil.disk_usage(app).free
        removed = apply_plan(app, planned, retention)
        result = {'state': 'completed', 'source_commit': identity['commit'], 'completed_at': now,
                  'keep_successful': DEFAULT_KEEP, 'protected_commits': planned['protected_commits'],
                  'removed': removed, 'removed_count': len(removed),
                  'removed_allocated_bytes': sum(c['bytes'] for c in removed),
                  'disk_free_bytes_before': before, 'disk_free_bytes_after': shutil.disk_usage(app).free,
                  'skipped': planned['skipped']}
        save(retention / 'status.json', result)
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app-root', required=True)
    parser.add_argument('--apply', action='store_true', help='delete only candidates from the verified plan')
    parser.add_argument('--force', action='store_true', help='ignore the daily throttle, never safety checks')
    args = parser.parse_args()
    try:
        result = run(Path(args.app_root), apply=args.apply, force=args.force)
        print(json.dumps(result, sort_keys=True, indent=2))
        return 0
    except (Failure, ValueError, OSError) as exc:
        print(json.dumps({'state': 'blocked', 'reason': str(exc) if isinstance(exc, Failure) else type(exc).__name__}))
        return 1


if __name__ == '__main__':
    sys.exit(main())
