"""Clock, operator-override and controller-boundary tests; synthetic hosts only."""
from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest import mock

import test_poller as fixtures

poller = fixtures.poller
OLD, NEW = fixtures.OLD, fixtures.NEW


def stamp(value):
    return datetime.fromisoformat(value).timestamp()


class WindowTests(unittest.TestCase):
    def test_half_open_window_edges_and_next_day(self):
        for time, allowed, next_time in (
                ('05:29:59.999999', False, '2026-12-10T05:30:00+08:00'),
                ('05:30:00', True, None), ('06:00:00', True, None),
                ('06:29:59.999999', True, None),
                ('06:30:00', False, '2026-12-11T05:30:00+08:00'),
                ('23:59:59', False, '2026-12-11T05:30:00+08:00')):
            with self.subTest(time=time):
                result = poller.activation_window(stamp('2026-12-10T'+time+'+08:00'))
                self.assertEqual(result['allowed'], allowed)
                self.assertEqual(result['timezone'], 'Asia/Shanghai')
                self.assertEqual(result['next_activation_at'], stamp(next_time) if next_time else None)

    def test_london_dst_and_host_timezone_cannot_shift_china_window(self):
        for date in ('2026-01-10', '2026-03-29', '2026-07-10', '2026-10-25', '2026-12-10'):
            for host in ('Europe/London', 'UTC', 'America/Los_Angeles'):
                with self.subTest(date=date, host=host), mock.patch.dict(os.environ, TZ=host):
                    self.assertTrue(poller.activation_window(stamp(date+'T21:30:00+00:00'))['allowed'])
                    self.assertFalse(poller.activation_window(stamp(date+'T22:30:00+00:00'))['allowed'])


class OverrideTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.path = Path(self.temporary.name)/poller.OVERRIDE_NAME
        self.now = stamp('2026-12-10T12:00:00+08:00')
        self.value = {'schema': 1, 'source_commit': NEW, 'approved_by': 'owner',
                      'approval_id': 'SYNTHETIC-approval', 'issued_at': self.now-10,
                      'expires_at': self.now+300}

    def write(self, value=None):
        poller.save(self.path, self.value if value is None else value)

    def check(self):
        return poller.activation_override(self.path, NEW, self.now)

    def test_override_is_candidate_bound_and_retains_only_approval_metadata(self):
        self.assertEqual(self.check(), {'state': 'absent'})
        self.write()
        result = self.check()
        self.assertEqual(result['state'], 'valid')
        self.assertEqual(result['approval_id'], self.value['approval_id'])
        self.assertNotIn('approved_by', result)
        self.assertEqual(poller.activation_override(self.path, OLD, self.now)['state'], 'different-candidate')

    def test_expiry_is_exclusive_and_never_auto_renewed(self):
        self.value['expires_at'] = self.now
        self.write(); before = self.path.read_bytes()
        self.assertEqual(self.check()['state'], 'expired')
        self.assertEqual(self.path.read_bytes(), before)
        self.assertTrue(self.path.exists())

    def test_malformed_future_overlong_or_unapproved_flags_fail_closed(self):
        for field, value in (('approved_by', 'operator'), ('approval_id', 'raw approval text\n'),
                             ('schema', True), ('issued_at', self.now+1), ('issued_at', True),
                             ('expires_at', self.now+3601), ('expires_at', float('inf')),
                             ('expires_at', 10**500),
                             ('expires_at', 'tomorrow'), ('extra', 'not allowed')):
            with self.subTest(field=field, value=value):
                changed = dict(self.value); changed[field] = value; self.write(changed)
                self.assertEqual(self.check()['state'], 'invalid')
        self.path.write_text('{bad')
        self.assertEqual(self.check()['state'], 'invalid')
        self.path.write_bytes(b'x'*4097)
        self.assertEqual(self.check()['state'], 'invalid')

    def test_unreadable_override_is_invalid_without_raising_a_deployment_error(self):
        with mock.patch.object(Path, 'lstat', side_effect=PermissionError):
            self.assertEqual(self.check()['state'], 'invalid')

    @unittest.skipIf(os.name == 'nt', 'POSIX file-mode and symlink controls')
    def test_unsafe_permissions_symlinks_and_special_files_refused(self):
        self.write(); self.path.chmod(0o644)
        self.assertEqual(self.check()['state'], 'invalid')
        self.path.unlink()
        target = self.path.with_name('actual.json'); poller.save(target, self.value)
        self.path.symlink_to(target)
        self.assertEqual(self.check()['state'], 'invalid')
        self.path.unlink(); os.mkfifo(self.path)
        self.assertEqual(self.check()['state'], 'invalid')


class ActivationBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.app = Path(self.temporary.name)
        self.state = self.app/'auto-deploy'; self.state.mkdir()
        self.now = stamp('2026-12-10T12:00:00+08:00')
        self.api = fixtures.FakeAPI()
        self.worker = poller.Poller({'schema': 1, 'repository': fixtures.REPO,
                                     'app_root': str(self.app), 'enabled': True, 'public_base': 'https://example.test',
                                     'retention_enabled': False}, self.api, clock=lambda: self.now)
        poller.save(self.worker.installed_path, {'source_commit': OLD})

    def prepared(self):
        root = self.app/'canary'; root.mkdir()
        poller.save(root/'prepare-receipt.json', {'state': 'prepared', 'attempt': '/synthetic/attempt'})
        return self.worker.operation(phase='prepared', sha=NEW, canary_root=str(root),
                                     package_root=str(self.app/'package'), stage=str(self.app))

    def rehearsed(self, sha=NEW):
        self.worker.operation(sha=sha, phase='deferred', rehearsed=sha, retry_after=0)

    def trial(self, outcome):
        """Run once() with a stand-in for the package and for every command."""
        stage = self.state/'packages'/NEW; stage.mkdir(parents=True, exist_ok=True)
        home = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, home)
        calls = []
        self.trials = home/'.local/share/sub2api-auto-canaries'
        self.attempt = self.app/'deploy-controller/attempts'/('20261210T040000Z-'+'a'*32)
        def command(script, args, **kwargs):
            calls.append(Path(script).name if Path(script).name != 'controller.py' else args[0])
            if Path(script).name == 'prepare_canary.py':
                root = Path(args[args.index('--root')+1]); (root/'postgres').mkdir(parents=True)
                for name in ('database.dump', 'new-sub2api', 'command-001.stderr'): (root/name).write_text('x')
                if outcome == 'failed':
                    poller.save(root/'failure.json', {'status': 'failed'})
                    raise poller.Failure('protected-command-failed')
                self.attempt.mkdir(parents=True, exist_ok=True)
                poller.save(root/'prepare-receipt.json', {'state': 'prepared', 'attempt': str(self.attempt)})
            if args[0] == 'close-untouched':
                if outcome == 'lock-held': (self.app/'deploy-controller/active.json').write_text('{}')
                return {'state': 'aborted_untouched', 'activated': False}
            return {}
        with mock.patch.object(poller.Path, 'home', return_value=home), \
                mock.patch.object(poller, 'verify_baseline', return_value={}), \
                mock.patch.object(self.api, 'is_descendant', return_value=True), \
                mock.patch.object(self.worker, 'stage',
                                  return_value=(stage, stage/'payload', {}, {'archive_sha256': 'd'*64})), \
                mock.patch.object(poller, 'cli', side_effect=command):
            try:
                result = self.worker.once()
            except poller.Failure as failure:
                result = str(failure)
        return result, calls

    def test_candidate_is_rehearsed_once_before_the_window(self):
        result, calls = self.trial('passed')
        self.assertEqual(result['state'], 'deferred')
        self.assertEqual(calls, ['prepare_canary.py', 'close-untouched'])
        self.assertEqual(list(self.trials.iterdir()), [])
        self.assertFalse(self.attempt.exists())
        self.api.calls.clear()
        self.assertEqual(self.trial('passed')[1], [])
        self.assertEqual(self.api.calls, ['main'])

    def test_failed_rehearsal_shows_early_and_is_tried_again_at_the_opening(self):
        self.assertEqual(self.trial('failed'), ('protected-command-failed', ['prepare_canary.py']))
        operation = poller.read_json(self.worker.operation_path)
        self.assertEqual(operation['phase'], 'canary_failed')
        opening = stamp('2026-12-11T05:30:00+08:00')
        self.assertEqual(operation['retry_after'], opening)
        self.now = opening-1
        result, calls = self.trial('passed')
        self.assertEqual((result['state'], result['reason'], calls), ('candidate-blocked', 'canary-failed', []))
        self.now = opening
        with mock.patch.object(self.worker, 'finish', return_value={'state': 'activation-pending'}):
            self.assertEqual(self.trial('passed')[1], ['prepare_canary.py', 'activate_prepared.py'])

    def test_nothing_is_deleted_without_proof_of_a_closed_trial(self):
        self.assertEqual(self.trial('lock-held')[0]['state'], 'deferred')
        self.assertTrue(self.attempt.is_dir())
        self.assertEqual(len(list(self.trials.iterdir())), 1)
        self.assertEqual(poller.read_json(self.worker.operation_path)['trial_cleanup'], 'deploy-lock-held')

    def test_attempt_stays_as_proof_when_the_trial_cannot_be_deleted(self):
        real = poller.shutil.rmtree
        def refuse(path, *args, **kwargs):
            if Path(path).parent.name == 'sub2api-auto-canaries': raise OSError('busy')
            real(path, *args, **kwargs)
        with mock.patch.object(poller.shutil, 'rmtree', side_effect=refuse):
            self.assertEqual(self.trial('passed')[0]['state'], 'deferred')
        self.assertTrue(self.attempt.is_dir())
        trial, = self.trials.iterdir()
        self.assertFalse((trial/'database.dump').exists() or (trial/'postgres').exists())

    def test_failed_trial_keeps_its_logs_but_no_customer_data(self):
        self.trial('failed')
        trial, = self.trials.iterdir()
        self.assertEqual(sorted(p.name for p in trial.iterdir()), ['command-001.stderr', 'failure.json'])

    def test_only_a_folder_of_the_right_place_and_name_is_deleted(self):
        parent = self.app/'trials'; good = parent/('a'*12+'-'+'b'*32)
        for path in (parent/'other', self.app/good.name):
            path.mkdir(parents=True)
            with self.assertRaisesRegex(poller.Failure, 'foreign-trial-folder'):
                self.worker.discard(path, parent, poller.TRIAL)
            self.assertTrue(path.is_dir())
        good.mkdir(); self.worker.discard(good, parent, poller.TRIAL)
        self.assertFalse(good.exists())

    def test_unfinished_checks_before_the_window_are_ordinary_waiting(self):
        self.api.green = False
        self.now = stamp('2026-12-11T05:25:00+08:00')
        result, calls = self.trial('passed')
        self.assertEqual((result['state'], result['reason'], calls), ('deferred', 'checks-not-green', []))
        self.assertEqual(poller.read_json(self.worker.operation_path)['retry_after'],
                         stamp('2026-12-11T05:30:00+08:00'))

    def override(self, expires=None):
        poller.save(self.state/poller.OVERRIDE_NAME, {
            'schema': 1, 'source_commit': NEW, 'approved_by': 'owner',
            'approval_id': 'SYNTHETIC-F3', 'issued_at': self.now-10,
            'expires_at': expires if expires is not None else self.now+300})

    def test_rehearsed_candidate_waits_without_staging_backoff_or_alert_error(self):
        self.rehearsed()
        with mock.patch.object(poller, 'verify_baseline') as baseline, \
                mock.patch.object(self.worker, 'stage') as stage:
            result = self.worker.once()
        stage.assert_not_called()
        baseline.assert_not_called()
        self.assertEqual(self.api.calls, ['main'])
        self.assertEqual(result['state'], 'deferred')
        self.assertNotIn('error', result)
        self.assertEqual(poller.read_json(self.worker.operation_path)['retry_after'], 0)
        self.assertEqual(poller.read_json(self.state/'status.json')['state'], 'deferred')

    def test_deferred_then_next_window_runs_all_gates_and_reaches_stage(self):
        self.rehearsed()
        self.assertEqual(self.worker.once()['state'], 'deferred')
        self.now = stamp('2026-12-11T05:30:00+08:00')
        self.api.calls.clear()
        with mock.patch.object(poller, 'verify_baseline', return_value={}) as baseline, \
                mock.patch.object(self.api, 'is_descendant', return_value=True) as descendant, \
                mock.patch.object(self.worker, 'stage', side_effect=poller.Failure('TEST-stop-at-stage')) as stage:
            with self.assertRaisesRegex(poller.Failure, '^TEST-stop-at-stage$'):
                self.worker.once()
        stage.assert_called_once_with(NEW)
        baseline.assert_called_once()
        descendant.assert_called_once_with(OLD, NEW)
        self.assertIn(('gate', NEW), self.api.calls)

    def test_pausing_a_deferred_candidate_avoids_all_network_requests(self):
        self.rehearsed()
        self.assertEqual(self.worker.once()['state'], 'deferred')
        (self.state/'PAUSED').touch(); self.api.calls.clear()
        self.assertEqual(self.worker.once()['state'], 'paused')
        self.assertEqual(self.api.calls, [])

    def test_main_advancing_while_deferred_gates_only_latest_descendant(self):
        self.rehearsed()
        self.assertEqual(self.worker.once()['state'], 'deferred')
        latest = '3'*40; self.api.main = latest; self.rehearsed(latest)
        result = self.worker.once()
        self.assertEqual(result['commit'], latest)
        self.now = stamp('2026-12-11T05:30:00+08:00'); self.api.calls.clear()
        with mock.patch.object(poller, 'verify_baseline', return_value={}), \
                mock.patch.object(self.api, 'is_descendant', return_value=True) as descendant, \
                mock.patch.object(self.worker, 'stage', side_effect=poller.Failure('TEST-stop-at-stage')) as stage:
            with self.assertRaisesRegex(poller.Failure, '^TEST-stop-at-stage$'):
                self.worker.once()
        descendant.assert_called_once_with(OLD, latest)
        stage.assert_called_once_with(latest)
        self.assertIn(('gate', latest), self.api.calls)
        self.assertNotIn(('gate', NEW), self.api.calls)

    def test_override_for_previous_main_does_not_authorize_advanced_main(self):
        self.override(); self.api.main = '3'*40; self.rehearsed('3'*40)
        with mock.patch.object(self.worker, 'stage') as stage:
            result = self.worker.once()
        stage.assert_not_called()
        self.assertEqual(result['state'], 'deferred')
        self.assertEqual(result['activation_gate']['override']['state'], 'different-candidate')
        self.assertEqual(self.api.calls, ['main'])

    def test_main_returns_zero_for_deferred_state(self):
        self.rehearsed()
        config = self.app/'config.json'; poller.save(config, {})
        with mock.patch.object(poller.sys, 'argv', ['poller.py', '--config', str(config)]), \
                mock.patch.object(poller.sys, 'platform', 'darwin'), \
                mock.patch.object(poller, 'Poller', return_value=self.worker), \
                mock.patch.object(poller, 'verify_baseline', return_value={}), \
                mock.patch('builtins.print') as output:
            self.assertEqual(poller.main(), 0)
            self.assertEqual(json.loads(output.call_args.args[0])['state'], 'deferred')

    def test_checks_pause_and_same_sha_keep_precedence_over_time_or_override(self):
        self.override()
        self.api.green = False
        with self.assertRaisesRegex(poller.Failure, 'checks-not-green'):
            self.worker.once()
        self.assertEqual(self.worker.once()['state'], 'candidate-blocked')
        (self.state/'PAUSED').touch(); self.api.calls.clear()
        self.assertEqual(self.worker.once()['state'], 'paused')
        self.assertEqual(self.api.calls, [])
        (self.state/'PAUSED').unlink(); self.api.main = OLD
        self.assertEqual(self.worker.once()['state'], 'up-to-date')

    def test_prepared_outside_window_closes_untouched_and_does_not_activate(self):
        self.prepared()
        with mock.patch.object(poller, 'cli', return_value={}) as command:
            result = self.worker.once()
        command.assert_called_once_with(self.app/'canary/controller.py',
            ['close-untouched', '--attempt', '/synthetic/attempt'], timeout=90)
        self.assertEqual(result['state'], 'deferred')
        self.assertEqual(poller.read_json(self.worker.operation_path)['phase'], 'deferred')

    def test_fresh_clock_after_prepare_or_checks_cannot_use_earlier_permission(self):
        self.now = stamp('2026-12-10T06:29:59+08:00')
        self.assertTrue(self.worker.activation_permission(NEW)['allowed'])
        operation = self.prepared()
        def checks(sha): self.now += 2
        with mock.patch.object(self.worker, 'gate_current', side_effect=checks), \
                mock.patch.object(poller, 'cli', return_value={}) as command:
            self.assertEqual(self.worker.resume(operation)['state'], 'deferred')
        self.assertEqual(command.call_args.args[1][0], 'close-untouched')

    def test_valid_override_logged_at_activation_and_expiry_rechecked(self):
        operation = self.prepared(); self.override()
        def activate(script, args, **kwargs):
            self.assertEqual(Path(script).name, 'activate_prepared.py')
            current = poller.read_json(self.worker.operation_path)
            self.assertEqual(current['phase'], 'activation_started')
            self.assertEqual(current['activation_gate']['basis'], 'owner-override')
            self.assertEqual(current['activation_gate']['override']['approval_id'], 'SYNTHETIC-F3')
        with mock.patch.object(poller, 'cli', side_effect=activate), \
                mock.patch.object(self.worker, 'finish', return_value={'state': 'activation-pending'}):
            self.worker.resume(operation)
        self.now += 300
        with mock.patch.object(poller, 'cli', return_value={}) as command:
            self.assertEqual(self.worker.resume(operation)['state'], 'deferred')
            self.assertEqual(command.call_args.args[1][0], 'close-untouched')

    def test_existing_activation_recovery_runs_outside_window_even_when_paused(self):
        (self.state/'PAUSED').touch()
        self.worker.operation(phase='activation_started', sha=NEW)
        with mock.patch.object(self.worker, 'finish', return_value={'state': 'committed'}) as finish:
            self.assertEqual(self.worker.once()['state'], 'committed')
            finish.assert_called_once()
        self.assertEqual(self.api.calls, [])

    def test_restart_observation_uses_swap_event_never_intent_as_restart(self):
        attempt = self.app/'attempt'; attempt.mkdir()
        events = attempt/'events.jsonl'
        rows = [{'event': 'activating', 'time': self.now-20},
                {'event': 'backend_swapped', 'time': self.now-5},
                {'event': 'backend_swapped', 'time': self.now+1000}]
        events.write_text('bad\n'+'\n'.join(json.dumps(x) for x in rows))
        result = self.worker.restart_observation({'activation_started_at': self.now-30}, {'attempt': str(attempt)})
        self.assertEqual(result['backend_swap_at'], self.now-5)
        self.assertIsNone(result['wrapper_sigterm_at'])
        events.unlink()
        self.assertEqual(self.worker.restart_observation({}, {'attempt': str(attempt)})['state'], 'unobserved')


if __name__ == '__main__':
    unittest.main()
