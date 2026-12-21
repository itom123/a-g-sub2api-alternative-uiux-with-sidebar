#!/usr/bin/env python3
"""Explicit, fail-closed closure of a never-configured prepare killed mid-copy.

Default is inspect only. This never activates, retries, changes puller policy,
restores a database, deletes snapshots, or repairs a configured/armed attempt.
Run reviewed tools outside the installed immutable tool directory, with python -I.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from types import SimpleNamespace
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location('incomplete_prepare_' + name, HERE / (name + '.py'))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


dc, pull = load('controller'), load('poller')


def require(value, message):
    if not value:
        raise dc.Failure(message)


def ordinary(path, directory=False):
    path = Path(path)
    require(not any(p.is_symlink() for p in (path,) + tuple(path.parents)), 'linked recovery input')
    require(path.is_dir() if directory else path.is_file(), 'missing recovery input')
    require(path.stat().st_uid == os.getuid() if hasattr(os, 'getuid') else True, 'foreign recovery input')
    return path


def related_preparers(attempt, canary):
    rows = subprocess.run(['ps', '-axo', 'pid=,args='], capture_output=True, text=True, timeout=10, check=True)
    found = []
    for row in rows.stdout.splitlines():
        parts = row.strip().split(None, 1)
        if len(parts) != 2 or int(parts[0]) == os.getpid():
            continue
        if any(name in parts[1] for name in ['controller.py', 'prepare_canary.py']) and any(str(p) in parts[1] for p in [attempt, canary]):
            found.append(int(parts[0]))
    return found


def probe_old(app, installed, config):
    local, public = urlsplit(config['local_base']), urlsplit(config['public_base'])
    require(local.scheme == 'http' and local.hostname in ['127.0.0.1', 'localhost', '::1'], 'nonlocal recovery probe')
    require(public.scheme == 'https' and bool(public.hostname), 'insecure recovery probe')
    require(all(not u.username and not u.password and not u.query and not u.fragment and u.path in ['', '/'] for u in [local, public]), 'unsafe recovery probe origin')
    a = SimpleNamespace(c={'listener_port': local.port or 80}, binary=lambda: app / 'bin/sub2api')
    identity = dc.live_identity(a, 'old')
    require(identity['build'] == {'version': installed['version'], 'commit': installed['source_commit']}, 'loaded runtime differs from installed baseline')
    dc.http_get(config['local_base'], '/health', 200)
    dc.http_get(config['public_base'], '/health', 200)
    dc.http_get(config['public_base'], '/api/v1/admin/accounts', 401)
    return identity


def inspect_locked(app, attempt, expected_old, expected_candidate):
    installed = dc.read_json(ordinary(app / 'auto-deploy/installed.json'))
    op = dc.read_json(ordinary(app / 'auto-deploy/operation.json'))
    require(installed['source_commit'] == expected_old, 'installed commit changed')
    require(op.get('sha') == expected_candidate and op.get('phase') == 'canary_failed', 'not the reviewed failed candidate')
    canary = Path(op['canary_root'])
    require(canary.parent == Path.home() / '.local/share/sub2api-auto-canaries', 'canary escaped its private root')
    require(re.fullmatch(expected_candidate[:12] + '-[a-f0-9]{32}', canary.name), 'candidate canary identity differs')
    ordinary(canary, True)
    active = ordinary(app / 'deploy-controller/active.json')
    owner = ordinary(attempt / 'lock-owner.json')
    require(dc.read_json(active) == dc.read_json(owner) == {'attempt': str(attempt)}, 'active lock is owned by another attempt')
    require(os.path.samestat(active.stat(), owner.stat()), 'active lock is not the original owner link')
    allowed = {'old-binary', 'new-binary', 'old-frontend', 'new-frontend', 'lock-owner.json',
               'prepare.lock', 'prepare-owner.json', 'processes', 'decisions', 'probe-results', 'jobs',
               'state.json', 'incomplete-close.json'}
    require(all(p.name in allowed and not p.is_symlink() for p in attempt.iterdir()), 'unrecognized incomplete attempt artifacts')
    forbidden = ['config.json', 'manifest.json', 'baseline.json', 'armed.json', 'activation.json', 'ready.json', 'events.jsonl', 'runner-ack.json', 'watchdog-ack.json']
    require(not any(os.path.lexists(attempt / name) for name in forbidden), 'configured or activated attempts require ordinary controller recovery')
    for directory in ['processes', 'decisions', 'probe-results', 'jobs']:
        path = ordinary(attempt / directory, True)
        require(not list(path.iterdir()), 'attempt has process, decision or job evidence')
    owner_file = attempt / 'prepare-owner.json'
    if os.path.lexists(owner_file):
        creator = dc.read_json(ordinary(owner_file))
        require(type(creator.get('pid')) is int and bool(creator.get('token')), 'prepare creator identity is missing')
        require(dc.process_token(creator['pid']) != creator['token'], 'prepare creator is still alive')
    require(not related_preparers(attempt, canary), 'related prepare process is still alive')
    failure = dc.read_json(ordinary(canary / 'failure.json'))
    receipt = dc.read_json(ordinary(canary / 'prepare-receipt.json'))
    invocation = dc.read_json(ordinary(canary / 'prepare-invocation.json'))
    require(failure.get('status') == 'failed' and failure.get('stage') == 'controller_prepare' and failure.get('activation_performed') is False, 'failure was not an untouched controller prepare')
    require(receipt.get('state') == 'unknown_or_failed' and receipt.get('do_not_retry_or_clear_lock') is True, 'uncertain prepare receipt differs')
    require(invocation.get('command') == 'prepare' and type(invocation.get('started')) in [int, float] and invocation['started'] < time.time() - 120, 'prepare invocation is not quiescent')
    package_root = app / 'auto-deploy/packages' / expected_candidate / 'payload'
    require(op.get('package_root') == str(package_root), 'candidate package path differs')
    manifest_path = ordinary(package_root / 'manifest.json')
    deployment = dc.read_json(ordinary(package_root.parent / 'deployment.json'))
    require(dc.digest(manifest_path) == deployment.get('manifest_sha256'), 'verified package manifest differs')
    package = dc.read_json(manifest_path)
    require(package.get('new_commit') == expected_candidate, 'package candidate identity differs')
    require(dc.digest(ordinary(canary / 'controller.py')) == package['controller_sha256'] == invocation['controller_sha256'], 'frozen controller provenance differs')
    require(dc.digest(ordinary(canary / 'new-sub2api')) == package['binary_sha256'], 'frozen candidate binary differs')
    config = dc.read_json(ordinary(canary / 'release-config.json'))
    require(config.get('app_root') == str(app) and config.get('old_build') == {'version': installed['version'], 'commit': expected_old} and config.get('new_build', {}).get('commit') == expected_candidate, 'original release configuration differs')
    evidence = dc.read_json(ordinary(canary / 'evidence.json'))
    dc.validate_evidence(evidence)
    proof = evidence['database_backup']
    require(proof.get('restored') is True and proof.get('reference') == str(canary / 'database.dump') and dc.digest(ordinary(canary / 'database.dump')) == proof.get('sha256'), 'final canary backup proof differs')
    canary_result = dc.read_json(ordinary(canary / 'canary-result.json'))
    require(canary_result.get('status') == 'passed' and canary_result.get('cleanup_verified') is True and canary_result.get('activation_performed') is False and canary_result.get('production_database_writes') is False, 'business canary or cleanup did not pass')
    require(evidence['canary'].get('reference') == str(canary / 'canary-result.json') and dc.digest(canary / 'canary-result.json') == evidence['canary'].get('sha256'), 'canary receipt provenance differs')
    baseline = pull.verify_baseline(app, installed)
    old = dc.read_json(ordinary(canary / 'baseline.json'))
    require(old.get('old_binary_sha256') == installed['binary_sha256'] and all(old.get(k) == baseline[k] for k in ['frontend_pointer', 'frontend_files', 'configuration_hashes']), 'original and current baseline differ')
    require(evidence.get('configuration_hashes') == baseline['configuration_hashes'], 'protected configuration proof differs')
    identity = probe_old(app, installed, config)
    return {'attempt': str(attempt), 'old_commit': expected_old, 'candidate_commit': expected_candidate,
            'old_binary_sha256': baseline['binary_sha256'], 'frontend_inventory_sha256': dc.tree_digest(baseline['frontend_files']),
            'loaded_identity': identity, 'activated': False, 'database_restored': False}


def validate_host_root(app):
    require(sys.platform == 'darwin' and app == Path.home() / '.local/share/sub2api', 'recovery is restricted to the standard macOS app root')


def recover(app, attempt, expected_old, expected_candidate, apply=False):
    app, attempt = Path(app).absolute(), Path(attempt).absolute()
    validate_host_root(app)
    ordinary(app, True)
    require(attempt.parent == app / 'deploy-controller/attempts' and re.fullmatch(r'\d{8}T\d{6}Z-[a-f0-9]{32}', attempt.name), 'attempt escaped its private root')
    ordinary(attempt, True)
    require(all(re.fullmatch('[a-f0-9]{40}', s) for s in [expected_old, expected_candidate]), 'exact old and candidate commits required')
    require(expected_old != expected_candidate, 'installed and failed candidate commits must differ')
    with pull.lock(app / 'auto-deploy/poller.lock'), dc.gate(app / 'deploy-controller/ownership.lock', wait=0), dc.gate(attempt / 'prepare.lock', wait=0):
        report = inspect_locked(app, attempt, expected_old, expected_candidate)
        state_path, proof_path = attempt / 'state.json', attempt / 'incomplete-close.json'
        if os.path.lexists(state_path):
            state = dc.read_json(ordinary(state_path))
            require(state == {'state': 'aborted_untouched', 'source': 'recover_prepare.py'}, 'existing attempt state is not this closure')
        if os.path.lexists(proof_path):
            proof = dc.read_json(ordinary(proof_path))
            require(all(proof.get(k) == report[k] for k in ['attempt', 'old_commit', 'candidate_commit', 'old_binary_sha256', 'frontend_inventory_sha256']), 'existing closure provenance differs')
        else:
            require(not os.path.lexists(state_path), 'terminal state has no closure provenance')
        if not apply:
            return dict(report, state='inspect_only', lock_released=False)
        # Persist provenance before the terminal state, then release only this
        # exact owner link. Interrupted bookkeeping can resume under all guards.
        if not os.path.lexists(proof_path):
            dc.save(proof_path, dict(report, recorded_at=time.time()))
        dc.save(state_path, {'state': 'aborted_untouched', 'source': 'recover_prepare.py'})
        again = inspect_locked(app, attempt, expected_old, expected_candidate)
        require(again['loaded_identity'] == report['loaded_identity'], 'runtime changed around administrative closure')
        (app / 'deploy-controller/active.json').unlink()
        dc.sync_dir(app / 'deploy-controller')
        return dict(report, state='aborted_untouched', lock_released=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app-root', required=True)
    parser.add_argument('--attempt', required=True)
    parser.add_argument('--expected-installed', required=True)
    parser.add_argument('--expected-candidate', required=True)
    parser.add_argument('--apply', action='store_true')
    a = parser.parse_args()
    return recover(a.app_root, a.attempt, a.expected_installed, a.expected_candidate, a.apply)


if __name__ == '__main__':
    try:
        print(json.dumps(main(), sort_keys=True))
    except Exception as exc:
        # Do not print raw subprocess output, configuration or private paths.
        print(json.dumps({'state': 'refused', 'error': str(exc) if isinstance(exc, dc.Failure) else type(exc).__name__}))
        raise SystemExit(1)
