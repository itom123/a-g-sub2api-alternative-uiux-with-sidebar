import importlib.util
import json
import os
from pathlib import Path
import shutil
import tempfile
import threading
import time
import unittest
from unittest import mock

HERE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('prepare_recovery_test_subject', HERE / 'recover_prepare.py')
recovery = importlib.util.module_from_spec(spec)
spec.loader.exec_module(recovery)
dc = recovery.dc
OLD, NEW = 'a' * 40, 'b' * 40


class SnapshotCopyTests(unittest.TestCase):
    def test_copies_are_bounded_parallel_independent_and_exact(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, target = Path(tmp) / 'source', Path(tmp) / 'target'
            source.mkdir()
            (source / 'index.html').write_text('<html>old</html>')
            for i in range(96):
                p = source / 'assets' / str(i // 12) / f'{i}.js'
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(bytes([i]) * 19)
            before = dc.tree_hashes(source)
            copy = shutil.copy2
            lock = threading.Lock()
            running, maximum = 0, 0

            def measured(src, dst):
                nonlocal running, maximum
                with lock:
                    running += 1
                    maximum = max(maximum, running)
                try:
                    time.sleep(.003)
                    return copy(src, dst)
                finally:
                    with lock:
                        running -= 1

            with mock.patch.object(dc.shutil, 'copy2', side_effect=measured):
                dc.copy_snapshot_tree(source, target)
            self.assertGreater(maximum, 1)
            self.assertLessEqual(maximum, 4)
            self.assertEqual(running, 0)
            self.assertEqual(dc.tree_hashes(target), before)
            self.assertNotEqual((source / 'index.html').stat().st_ino, (target / 'index.html').stat().st_ino)
            (target / 'index.html').write_text('changed only in snapshot')
            self.assertEqual(dc.tree_hashes(source), before)

    def test_failed_copy_is_not_reported_as_a_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'source'
            source.mkdir()
            (source / 'index.html').write_text('index')
            copy = shutil.copy2

            def broken(src, dst):
                if Path(src).name == 'index.html':
                    raise OSError('synthetic copy failure')
                return copy(src, dst)

            with mock.patch.object(dc.shutil, 'copy2', side_effect=broken):
                with self.assertRaises((OSError, shutil.Error)):
                    dc.copy_snapshot_tree(source, Path(tmp) / 'target')


class IncompletePrepareTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.home = Path(self.temp.name)
        self.app = self.home / '.local/share/sub2api'
        self.base = self.app / 'deploy-controller'
        self.attempt = self.base / 'attempts' / ('20261209T033642Z-' + 'c' * 32)
        self.canary = self.home / '.local/share/sub2api-auto-canaries' / (NEW[:12] + '-' + 'd' * 32)
        for p in [self.app / 'auto-deploy', self.app / 'bin', self.app / 'frontend/releases/live', self.attempt, self.canary]:
            p.mkdir(parents=True, exist_ok=True)
        self.frontend = self.app / 'frontend/releases/live'
        (self.frontend / 'index.html').write_text('released frontend')
        (self.app / 'bin/sub2api').write_bytes(b'old binary')
        for name in dc.PROTECTED_CONFIGURATION:
            (self.app / name).write_text('protected:' + name)
        self.installed = self.actual_baseline(self.app, 'old', OLD)
        self.write(self.app / 'auto-deploy/installed.json', self.installed)
        self.package = self.app / 'auto-deploy/packages' / NEW / 'payload'
        self.package.mkdir(parents=True)
        self.write(self.app / 'auto-deploy/operation.json', {'sha': NEW, 'phase': 'canary_failed', 'retry_after': time.time() + 86400,
            'canary_root': str(self.canary), 'package_root': str(self.package)})
        self.write(self.attempt / 'lock-owner.json', {'attempt': str(self.attempt)})
        os.link(self.attempt / 'lock-owner.json', self.base / 'active.json')
        for name in ['processes', 'decisions', 'probe-results', 'jobs']:
            (self.attempt / name).mkdir()
        (self.attempt / 'old-binary').write_bytes(b'partial staging copy')
        self.write(self.canary / 'failure.json', {'status': 'failed', 'stage': 'controller_prepare', 'activation_performed': False})
        self.write(self.canary / 'prepare-receipt.json', {'state': 'unknown_or_failed', 'do_not_retry_or_clear_lock': True})
        (self.canary / 'controller.py').write_bytes(b'frozen controller provenance')
        (self.canary / 'new-sub2api').write_bytes(b'frozen candidate')
        (self.canary / 'database.dump').write_bytes(b'private canary backup proof')
        self.write(self.canary / 'prepare-invocation.json', {'command': 'prepare', 'started': time.time() - 300,
            'controller_sha256': dc.digest(self.canary / 'controller.py')})
        manifest = {'new_commit': NEW, 'controller_sha256': dc.digest(self.canary / 'controller.py'),
            'binary_sha256': dc.digest(self.canary / 'new-sub2api')}
        self.write(self.package / 'manifest.json', manifest)
        self.write(self.package.parent / 'deployment.json', {'manifest_sha256': dc.digest(self.package / 'manifest.json')})
        self.write(self.canary / 'release-config.json', {'app_root': str(self.app), 'old_build': {'version': 'old', 'commit': OLD},
            'new_build': {'version': 'new', 'commit': NEW}, 'local_base': 'http://127.0.0.1:8080', 'public_base': 'https://api.example.test'})
        self.write(self.canary / 'canary-result.json', {'status': 'passed', 'cleanup_verified': True, 'activation_performed': False, 'production_database_writes': False})
        self.write(self.canary / 'evidence.json', {'reviewed': True, 'reviewer': 'fixture', 'rollback_compatible': True,
            'database_backup': {'verified': True, 'restored': True, 'reference': str(self.canary / 'database.dump'), 'sha256': dc.digest(self.canary / 'database.dump')},
            'canary': {'eligible': True, 'reference': str(self.canary / 'canary-result.json'), 'sha256': dc.digest(self.canary / 'canary-result.json')},
            'configuration_hashes': self.installed['configuration_hashes']})
        self.write(self.canary / 'baseline.json', {**self.installed, 'old_binary_sha256': self.installed['binary_sha256']})
        self.identity = {'pid': 123, 'token': 'birth', 'build': {'version': 'old', 'commit': OLD}}
        self.patches = [mock.patch.object(recovery, 'validate_host_root', side_effect=lambda app: self.assertEqual(app, self.app)),
            mock.patch.object(recovery.Path, 'home', return_value=self.home),
            mock.patch.object(recovery, 'related_preparers', return_value=[]),
            mock.patch.object(recovery, 'probe_old', side_effect=lambda *a: dict(self.identity)),
            mock.patch.object(recovery.pull, 'baseline', side_effect=self.actual_baseline)]
        for patch in self.patches:
            patch.start()
            self.addCleanup(patch.stop)

    @staticmethod
    def write(path, value):
        path.write_text(json.dumps(value), encoding='utf-8')

    def actual_baseline(self, app, version, commit):
        return {'version': version, 'source_commit': commit, 'binary_sha256': dc.digest(app / 'bin/sub2api'),
            'frontend_pointer': 'releases/live', 'frontend_files': dc.tree_hashes(app / 'frontend/releases/live'),
            'configuration_hashes': {n: dc.digest(app / n) for n in dc.PROTECTED_CONFIGURATION}}

    def recover(self, apply=False):
        return recovery.recover(self.app, self.attempt, OLD, NEW, apply)

    def test_inspect_then_close_preserves_app_policy_canary_and_snapshots(self):
        files = [self.app / 'auto-deploy/installed.json', self.app / 'auto-deploy/operation.json', self.app / 'bin/sub2api',
                 self.frontend / 'index.html', self.app / '.env', self.canary / 'failure.json', self.attempt / 'old-binary']
        before = {p: p.read_bytes() for p in files}
        report = self.recover()
        self.assertEqual(report['state'], 'inspect_only')
        self.assertTrue((self.base / 'active.json').exists())
        self.assertFalse((self.attempt / 'state.json').exists())
        report = self.recover(True)
        self.assertTrue(report['lock_released'])
        self.assertFalse(report['activated'])
        self.assertFalse((self.base / 'active.json').exists())
        self.assertEqual(before, {p: p.read_bytes() for p in files})
        self.assertEqual(dc.read_json(self.attempt / 'state.json')['state'], 'aborted_untouched')
        self.assertFalse((self.attempt / 'config.json').exists())

    def test_rejects_configured_armed_or_running_attempts(self):
        for name in ['config.json', 'manifest.json', 'armed.json', 'activation.json', 'ready.json']:
            with self.subTest(name=name):
                p = self.attempt / name
                self.write(p, {})
                with self.assertRaises(dc.Failure): self.recover(True)
                p.unlink()
        with mock.patch.object(recovery, 'related_preparers', return_value=[456]):
            with self.assertRaises(dc.Failure): self.recover(True)
        self.assertTrue((self.base / 'active.json').exists())

    def test_rejects_live_creator_and_busy_prepare_lock(self):
        self.write(self.attempt / 'prepare-owner.json', {'pid': os.getpid(), 'token': dc.process_token(os.getpid())})
        with self.assertRaises(dc.Failure): self.recover(True)
        (self.attempt / 'prepare-owner.json').unlink()
        with dc.gate(self.attempt / 'prepare.lock'):
            with self.assertRaises(dc.Failure): self.recover(True)

    def test_rejects_active_owner_and_provenance_drift(self):
        for path, value in [(self.base / 'active.json', {'attempt': 'somewhere else'}),
                            (self.canary / 'prepare-invocation.json', {'command': 'prepare', 'started': time.time() - 300, 'controller_sha256': '0'*64}),
                            (self.canary / 'failure.json', {'status': 'failed', 'stage': 'activation', 'activation_performed': True})]:
            with self.subTest(path=path.name):
                before = path.read_bytes()
                self.write(path, value)
                with self.assertRaises(dc.Failure): self.recover(True)
                path.write_bytes(before)

    def test_rejects_drifted_binary_frontend_and_protected_configuration(self):
        for path in [self.app / 'bin/sub2api', self.frontend / 'index.html', self.app / '.env', self.canary / 'database.dump']:
            with self.subTest(path=path.name):
                before = path.read_bytes()
                path.write_bytes(b'drift')
                with self.assertRaises((dc.Failure, recovery.pull.Failure)): self.recover(True)
                path.write_bytes(before)
        self.assertTrue((self.base / 'active.json').exists())

    def test_no_new_state_when_runtime_changes_before_release(self):
        with mock.patch.object(recovery, 'probe_old', side_effect=[self.identity, {**self.identity, 'pid': 124}]):
            with self.assertRaises(dc.Failure): self.recover(True)
        self.assertTrue((self.base / 'active.json').exists())
        # The immutable closure journal permits completing bookkeeping only
        # after every guard is checked again; it never restarts the candidate.
        self.assertEqual(self.recover(True)['state'], 'aborted_untouched')

    def test_rejects_nonempty_jobs_and_unreviewed_state(self):
        self.write(self.attempt / 'jobs/runner.plist', {})
        with self.assertRaises(dc.Failure): self.recover(True)
        (self.attempt / 'jobs/runner.plist').unlink()
        self.write(self.attempt / 'state.json', {'state': 'prepared'})
        with self.assertRaises(dc.Failure): self.recover(True)

    def test_rejects_wrong_candidate_unknown_artifacts_and_recent_invocation(self):
        with self.assertRaises(dc.Failure): recovery.recover(self.app, self.attempt, OLD, 'e'*40, True)
        self.write(self.attempt / 'unrecognized.json', {})
        with self.assertRaises(dc.Failure): self.recover(True)
        (self.attempt / 'unrecognized.json').unlink()
        p = self.canary / 'prepare-invocation.json'
        invocation = dc.read_json(p)
        self.write(p, {**invocation, 'started': time.time()})
        with self.assertRaises(dc.Failure): self.recover(True)

    def test_rejects_replaced_owner_link_even_with_identical_json(self):
        active = self.base / 'active.json'
        active.unlink()
        self.write(active, {'attempt': str(self.attempt)})
        with self.assertRaises(dc.Failure): self.recover(True)

    def test_rejects_failed_canary_cleanup_unrestored_backup_and_wrong_phase(self):
        for path, field, value in [(self.canary / 'canary-result.json', 'cleanup_verified', False),
                                   (self.app / 'auto-deploy/operation.json', 'phase', 'activation_started')]:
            with self.subTest(field=field):
                before = path.read_bytes()
                self.write(path, {**dc.read_json(path), field: value})
                with self.assertRaises(dc.Failure): self.recover(True)
                path.write_bytes(before)
        path = self.canary / 'evidence.json'
        evidence = dc.read_json(path)
        evidence['database_backup']['restored'] = False
        self.write(path, evidence)
        with self.assertRaises(dc.Failure): self.recover(True)

    def test_respects_poller_and_controller_ownership_locks(self):
        with recovery.pull.lock(self.app / 'auto-deploy/poller.lock'):
            with self.assertRaises(recovery.pull.Failure): self.recover(True)
        with dc.gate(self.base / 'ownership.lock'):
            with self.assertRaises(dc.Failure): self.recover(True)
        self.assertTrue((self.base / 'active.json').exists())


class ProductionRootGuardTests(unittest.TestCase):
    def test_never_accepts_an_arbitrary_host_root(self):
        with self.assertRaises(dc.Failure):
            recovery.validate_host_root(Path(tempfile.gettempdir()) / 'not-production')

    def test_loaded_candidate_cannot_be_closed_as_an_untouched_old_runtime(self):
        installed = {'version': 'old', 'source_commit': OLD}
        config = {'local_base': 'http://127.0.0.1:8080', 'public_base': 'https://api.example.test'}
        with mock.patch.object(dc, 'live_identity', return_value={'build': {'version': 'new', 'commit': NEW}}), mock.patch.object(dc, 'http_get') as request:
            with self.assertRaises(dc.Failure): recovery.probe_old(Path(tempfile.gettempdir()), installed, config)
            request.assert_not_called()


if __name__ == '__main__':
    unittest.main()
