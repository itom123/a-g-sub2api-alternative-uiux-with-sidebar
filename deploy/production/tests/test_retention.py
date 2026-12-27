import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('tested_retention', ROOT / 'retention.py')
retention = importlib.util.module_from_spec(spec)
spec.loader.exec_module(retention)
NOW = 2000000000


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding='utf-8')


class RetentionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.app = self.root / 'sub2api'
        self.state = self.app / 'auto-deploy'
        self.canaries = self.root / 'sub2api-auto-canaries'
        self.attempts = self.app / 'deploy-controller/attempts'
        self.frontends = self.app / 'frontend/releases'
        self.ids = [str(i) * 40 for i in range(7)]
        self.names = ['20261031T000000Z-' + '0' * 32] + [f'2026110{i}T000000Z-' + str(i) * 32 for i in range(1, 7)]
        for parent in (self.state, self.canaries, self.attempts, self.frontends, self.app / 'bin'):
            parent.mkdir(parents=True, exist_ok=True)
        for i in range(7):
            front = self.frontends / self.names[i]
            front.mkdir()
            (front / 'index.html').write_bytes(b'frontend-' + bytes([i]))
        for i in range(1, 7):
            package = self.state / 'packages' / self.ids[i] / 'payload'
            (package / 'tools').mkdir(parents=True)
            write(package / 'manifest.json', {'new_commit': self.ids[i]})
            (package / 'payload.bin').write_bytes(b'x' * 65536)
            attempt = self.attempts / self.names[i]
            write(attempt / 'config.json', {'app_root': str(self.app), 'fake': False,
                  'new_build': {'commit': self.ids[i]}, 'old_build': {'commit': self.ids[i - 1]},
                  'new_frontend_target': str(self.frontends / self.names[i]),
                  'old_frontend_pointer': str(self.frontends / self.names[i - 1])})
            write(attempt / 'state.json', {'state': 'committed'})
            write(attempt / 'decision.json', {'decision': 'committed'})
            canary = self.canary(i)
            write(canary / 'canary-result.json', {'status': 'passed', 'cleanup_verified': True})
            write(canary / 'package.json', {'new_commit': self.ids[i]})
            write(canary / 'prepare-receipt.json', {'state': 'prepared', 'attempt': str(attempt)})
            write(canary / 'activation-terminal.json', {'state': {'state': 'committed'}, 'host_lock_held': False,
                                                       'attempt': str(attempt)})
            (canary / 'database.dump').write_bytes(b'old test copy' * 8192)
        binary = self.app / 'bin/sub2api'
        binary.write_bytes(b'current application')
        pointer = str(self.frontends / self.names[6])
        write(self.state / 'installed.json', {'source_commit': self.ids[6], 'frontend_pointer': pointer,
              'attempt': str(self.attempts / self.names[6]), 'binary_sha256': hashlib.sha256(binary.read_bytes()).hexdigest()})
        write(self.state / 'operation.json', {'sha': self.ids[6], 'phase': 'committed', 'canary_root': str(self.canary(6))})
        try:
            os.symlink(pointer, self.app / 'frontend/current', target_is_directory=True)
            os.symlink(self.state / 'packages' / self.ids[6] / 'payload/tools', self.state / 'current', target_is_directory=True)
        except OSError as exc:
            self.skipTest('directory symlinks unavailable: ' + type(exc).__name__)
        installed = json.loads((self.state / 'installed.json').read_text())
        installed['frontend_pointer'] = os.readlink(self.app / 'frontend/current')
        write(self.state / 'installed.json', installed)
        self.env = self.app / '.env'
        self.env.write_bytes(b'fixture configuration, never deleted')
        self.database = self.app / 'data/production.db'
        self.database.parent.mkdir()
        self.database.write_bytes(b'fixture production data')
        self.backup = self.app / 'backups/retained.dump'
        self.backup.parent.mkdir()
        self.backup.write_bytes(b'ordinary backup')
        for p in self.root.rglob('*'):
            if p.is_dir() and not p.is_symlink():
                os.utime(p, (NOW - 7200, NOW - 7200))

    def canary(self, i):
        return self.canaries / (self.ids[i][:12] + '-' + str(i) * 32)

    def test_plan_keeps_current_two_previous_attempts_and_their_direct_baselines(self):
        plan = retention.run(self.app, now=NOW)
        self.assertEqual(plan['state'], 'dry-run')
        self.assertEqual(set(plan['protected_commits']), set(self.ids[3:7]))
        paths = {Path(c['path']) for c in plan['candidates']}
        self.assertIn(self.canary(1), paths)
        self.assertIn(self.state / 'packages' / self.ids[2], paths)
        self.assertIn(self.attempts / self.names[3], paths)
        self.assertIn(self.frontends / self.names[2], paths)
        for i in range(3, 7):
            self.assertNotIn(self.state / 'packages' / self.ids[i], paths)
            self.assertNotIn(self.frontends / self.names[i], paths)
        for i in range(4, 7):
            self.assertNotIn(self.canary(i), paths)
        self.assertIn(self.canary(3), paths, 'baseline package references do not retain obsolete database clones')
        self.assertTrue(self.canary(1).exists(), 'dry run must not remove data')

    def test_apply_removes_only_retired_copies_and_preserves_runtime_data_and_rollback(self):
        result = retention.run(self.app, apply=True, now=NOW)
        self.assertEqual(result['state'], 'completed')
        self.assertGreater(result['removed_count'], 0)
        self.assertFalse(self.canary(1).exists())
        self.assertFalse((self.state / 'packages' / self.ids[2]).exists())
        self.assertEqual(self.database.read_bytes(), b'fixture production data')
        self.assertEqual(self.env.read_bytes(), b'fixture configuration, never deleted')
        self.assertEqual(self.backup.read_bytes(), b'ordinary backup')
        self.assertTrue(self.canary(6).exists())
        self.assertTrue(self.canary(5).exists())
        self.assertTrue(self.canary(4).exists())
        self.assertFalse((self.state / 'retention/pending.json').exists())
        self.assertFalse(list((self.state / 'retention/trash').iterdir()))

    def test_daily_maintenance_is_throttled_but_force_does_not_repeat_deletion(self):
        retention.run(self.app, apply=True, now=NOW)
        self.assertEqual(retention.run(self.app, apply=True, now=NOW + 1)['state'], 'not-due')
        self.assertEqual(retention.run(self.app, apply=True, force=True, now=NOW + 2)['removed_count'], 0)

    def test_active_controller_or_unsettled_operation_prevents_all_deletion(self):
        write(self.app / 'deploy-controller/active.json', {'attempt': 'in flight'})
        with self.assertRaisesRegex(retention.Failure, 'deployment-active'):
            retention.run(self.app, apply=True, now=NOW)
        (self.app / 'deploy-controller/active.json').unlink()
        write(self.state / 'operation.json', {'sha': self.ids[6], 'phase': 'canary_started'})
        with self.assertRaisesRegex(retention.Failure, 'deployment-not-settled'):
            retention.run(self.app, apply=True, now=NOW)
        self.assertTrue(self.canary(1).exists())

    def test_missing_or_failed_cleanup_proof_and_postgres_pid_are_retained(self):
        write(self.canary(1) / 'canary-result.json', {'status': 'failed', 'cleanup_verified': False})
        (self.canary(2) / 'postgres').mkdir()
        (self.canary(2) / 'postgres/postmaster.pid').write_text('123')
        result = retention.run(self.app, apply=True, now=NOW)
        self.assertTrue(self.canary(1).exists())
        self.assertTrue(self.canary(2).exists())
        self.assertTrue(any(x['reason'] == 'unrecognized-or-cleanup-unproven' for x in result['skipped']))

    def test_retired_retry_of_current_commit_does_not_accumulate_database_copies(self):
        attempt = self.attempts / self.names[1]
        config = retention.read(attempt / 'config.json')
        config['new_build']['commit'] = self.ids[6]
        write(attempt / 'config.json', config)
        write(attempt / 'state.json', {'state': 'rolled_back'})
        write(attempt / 'decision.json', {'decision': 'rolled_back'})
        write(self.canary(1) / 'package.json', {'new_commit': self.ids[6]})
        write(self.canary(1) / 'activation-terminal.json', {'attempt': str(attempt),
              'state': {'state': 'rolled_back'}, 'host_lock_held': False})
        retry = self.canaries / (self.ids[6][:12] + '-' + '1' * 32)
        self.canary(1).rename(retry)
        os.utime(retry, (NOW - 7200, NOW - 7200))
        retention.run(self.app, apply=True, now=NOW)
        self.assertFalse(retry.exists())
        self.assertTrue(self.canary(6).exists())

    def abort(self, i, **files):
        """The attempt was prepared and closed again: no decision, no activation, no terminal receipt."""
        attempt = self.attempts / self.names[i]
        write(attempt / 'state.json', {'state': 'aborted_untouched'})
        (attempt / 'decision.json').unlink()
        (self.canary(i) / 'activation-terminal.json').unlink()
        for name, value in files.items():
            write(attempt / (name.replace('_', '-') + '.json'), value)
        os.utime(attempt, (NOW - 7200, NOW - 7200))
        os.utime(self.canary(i), (NOW - 7200, NOW - 7200))
        return attempt

    def test_rehearsals_leave_neither_attempt_nor_database_copy(self):
        attempt = self.abort(1)
        result = retention.run(self.app, apply=True, now=NOW)
        self.assertFalse(attempt.exists())
        self.assertFalse(self.canary(1).exists())
        kinds = [x['kind'] for x in result['removed']]
        self.assertLess(max(i for i, k in enumerate(kinds) if k == 'canary'), kinds.index('attempt'))

    def test_a_rehearsal_does_not_push_a_successful_release_out_of_the_kept_three(self):
        newest = self.attempts / ('20261107T000000Z-' + '7' * 32)
        write(newest / 'config.json', {'app_root': str(self.app), 'fake': False,
              'new_build': {'commit': '7' * 40}, 'old_build': {'commit': self.ids[6]}})
        write(newest / 'state.json', {'state': 'aborted_untouched'})
        os.utime(newest, (NOW - 7200, NOW - 7200))
        result = retention.run(self.app, apply=True, now=NOW)
        self.assertFalse(newest.exists())
        self.assertEqual(set(result['protected_commits']), set(self.ids[3:7]))
        for i in range(4, 7):
            self.assertTrue((self.attempts / self.names[i]).exists())

    def test_interrupted_startup_closed_as_rollback_is_recognized(self):
        attempt = self.abort(1, decision={'decision': 'rollback'}, armed={'expiry': 1})
        retention.run(self.app, apply=True, now=NOW)
        self.assertFalse(attempt.exists())

    def test_aborted_attempt_with_any_activation_evidence_is_retained(self):
        for i, files in ((1, {'activation': {'deadline': 1}}), (2, {'decision': {'decision': 'committed'}})):
            with self.subTest(files=files):
                attempt = self.abort(i, **files)
                paths = [x['path'] for x in retention.run(self.app, now=NOW)['candidates']]
                self.assertNotIn(str(attempt), paths)
                self.assertNotIn(str(self.canary(i)), paths)

    def test_incomplete_preparation_needs_its_own_closing_proof(self):
        attempt = self.abort(1)
        (attempt / 'config.json').unlink()
        os.utime(attempt, (NOW - 7200, NOW - 7200))
        retention.run(self.app, apply=True, now=NOW)
        self.assertTrue(attempt.exists())
        for proof, gone in (({'attempt': '/somewhere/else', 'activated': False}, False), ({'attempt': str(attempt), 'activated': True}, False),
                            ({'attempt': str(attempt), 'activated': False}, True)):
            write(attempt / 'incomplete-close.json', dict(proof, candidate_commit=self.ids[1], old_commit=self.ids[0]))
            os.utime(attempt, (NOW - 7200, NOW - 7200))
            retention.run(self.app, apply=True, force=True, now=NOW)
            self.assertEqual(not attempt.exists(), gone)

    def test_rolled_back_attempt_as_the_controller_records_it(self):
        attempt = self.attempts / self.names[1]
        write(attempt / 'state.json', {'state': 'rolled_back'})
        write(attempt / 'decision.json', {'decision': 'rollback'})
        os.utime(attempt, (NOW - 7200, NOW - 7200))
        retention.run(self.app, apply=True, now=NOW)
        self.assertFalse(attempt.exists())

    def test_rollback_that_failed_is_never_removed(self):
        attempt = self.attempts / self.names[1]
        write(attempt / 'state.json', {'state': 'rollback_failed'})
        write(attempt / 'decision.json', {'decision': 'rollback'})
        os.utime(attempt, (NOW - 7200, NOW - 7200))
        retention.run(self.app, apply=True, now=NOW)
        self.assertTrue(attempt.exists())
        self.assertTrue(self.canary(1).exists())

    def fail(self, i, age):
        root = self.canary(i)
        for name in ('canary-result.json', 'prepare-receipt.json', 'activation-terminal.json'):
            (root / name).unlink()
        write(root / 'failure.json', {'status': 'failed', 'stage': 'restored_only_payment_fixture', 'activation_performed': False})
        os.utime(root, (NOW - age, NOW - age))
        return root

    def test_failed_trial_stays_for_a_day_and_then_goes(self):
        recent, old = self.fail(1, 86000), self.fail(2, 86500)
        retention.run(self.app, apply=True, now=NOW)
        self.assertTrue(recent.exists())
        self.assertFalse(old.exists())

    def test_failed_trial_is_retained_when_current_running_or_near_the_controller(self):
        cases = [self.fail(i, 10 * 86400) for i in (1, 2, 3, 6)]
        write(cases[0] / 'prepare-invocation.json', {'command': 'prepare'})
        (cases[1] / 'postgres').mkdir()
        (cases[1] / 'postgres/postmaster.pid').write_text('123')
        write(cases[2] / 'failure.json', {'status': 'failed', 'activation_performed': True})
        for root in cases:
            os.utime(root, (NOW - 10 * 86400, NOW - 10 * 86400))
        retention.run(self.app, apply=True, now=NOW)
        for root in cases:
            self.assertTrue(root.exists(), root.name)

    def test_old_canary_with_removed_controller_still_requires_terminal_receipt(self):
        import shutil
        shutil.rmtree(self.attempts / self.names[1])
        plan = retention.run(self.app, now=NOW)
        self.assertIn(str(self.canary(1)), [x['path'] for x in plan['candidates']])
        (self.canary(1) / 'activation-terminal.json').unlink()
        plan = retention.run(self.app, now=NOW)
        self.assertNotIn(str(self.canary(1)), [x['path'] for x in plan['candidates']])

    def test_recent_copies_and_unknown_directories_are_retained(self):
        os.utime(self.canary(1), (NOW - 10, NOW - 10))
        unknown = self.canaries / 'unrelated-project'
        unknown.mkdir()
        retention.run(self.app, apply=True, now=NOW)
        self.assertTrue(unknown.exists())
        self.assertTrue(self.canary(1).exists())

    def test_top_level_and_nested_symlinks_never_delete_the_outside_target(self):
        outside = self.root / 'outside'
        outside.mkdir()
        sentinel = outside / 'keep.txt'
        sentinel.write_text('keep')
        os.symlink(outside, self.canaries / ('a' * 12 + '-' + 'a' * 32), target_is_directory=True)
        os.symlink(outside, self.canary(1) / 'nested-link', target_is_directory=True)
        retention.run(self.app, apply=True, now=NOW)
        self.assertEqual(sentinel.read_text(), 'keep')
        self.assertTrue((self.canaries / ('a' * 12 + '-' + 'a' * 32)).is_symlink())

    def test_both_deployment_locks_exclude_cleanup(self):
        for path in (self.state / 'poller.lock', self.app / 'deploy-controller/ownership.lock'):
            with self.subTest(path=path), retention.lock(path):
                with self.assertRaisesRegex(retention.Failure, 'deployment-lock-busy'):
                    retention.run(self.app, apply=True, now=NOW)
        self.assertTrue(self.canary(1).exists())

    def test_pointer_drift_after_planning_aborts_before_deleting_any_candidate(self):
        plan = retention.plan(self.app, now=NOW)
        retention_dir = self.state / 'retention'
        retention_dir.mkdir()
        installed = retention.read(self.state / 'installed.json')
        installed['extra'] = 'concurrent change'
        write(self.state / 'installed.json', installed)
        with self.assertRaisesRegex(retention.Failure, 'deployment-changed-before-retirement'):
            retention.apply_plan(self.app, plan, retention_dir)
        self.assertTrue(self.canary(1).exists())

    def test_interrupted_quarantine_delete_is_resumed_without_replaying_a_deploy(self):
        with mock.patch.object(retention, 'erase_trash', side_effect=RuntimeError('simulated crash')):
            with self.assertRaisesRegex(RuntimeError, 'simulated crash'):
                retention.run(self.app, apply=True, now=NOW)
        self.assertTrue((self.state / 'retention/pending.json').exists())
        result = retention.run(self.app, apply=True, now=NOW + 1)
        self.assertTrue(any(x.get('recovered') for x in result['removed']))
        self.assertFalse((self.state / 'retention/pending.json').exists())
        self.assertEqual(retention.read(self.state / 'operation.json')['phase'], 'committed')

    def test_tampered_quarantine_path_is_rejected_and_outside_data_is_preserved(self):
        private = self.state / 'retention'
        private.mkdir()
        outside = self.root / ('b' * 32)
        outside.mkdir()
        (outside / 'keep').write_text('keep')
        write(private / 'pending.json', {'trash': str(outside), 'device': outside.stat().st_dev,
              'inode': outside.stat().st_ino, 'kind': 'canary', 'name': 'old', 'bytes': 100})
        with self.assertRaisesRegex(retention.Failure, 'unsafe-retirement-path'):
            retention.run(self.app, apply=True, now=NOW)
        self.assertTrue((outside / 'keep').exists())


if __name__ == '__main__':
    unittest.main()
