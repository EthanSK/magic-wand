"""Disposable filesystem fixtures: no real app, signing, service or hardware actions."""
import importlib.util
import json
import os
import plistlib
from pathlib import Path
import platform
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('receiver_replacement',
    Path(__file__).resolve().parents[1] / 'scripts/receiver_replacement.py')
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ReceiverReplacementFixtures(unittest.TestCase):
    def test_designated_requirement_is_inline_not_a_file_path(self):
        with patch.object(MODULE.subprocess, 'run') as run:
            MODULE._verify_signature(Path('/disposable/candidate.app'))
        self.assertEqual(run.call_count, 2)
        self.assertEqual(run.call_args_list[1].args[0][3], '=identifier "com.ethansk.wand-receiver"')
        self.assertTrue(all(call.kwargs['check'] for call in run.call_args_list))

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='receiver-fixture-', suffix='.noindex')
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.applications = self.root / 'Applications'
        self.applications.mkdir()
        self.destination = self.applications / 'Wand Receiver.app'
        self.candidate = self.root / 'candidate.app'
        self.journal = self.root / 'state/transaction.json'
        self.make_bundle(self.destination, 'old')
        self.make_bundle(self.candidate, 'new')

    def make_bundle(self, app, contents):
        (app / 'Contents/MacOS').mkdir(parents=True)
        (app / 'Contents/Info.plist').write_bytes(plistlib.dumps({
            'CFBundleIdentifier': 'com.ethansk.wand-receiver',
            'CFBundleExecutable': 'WandReceiver'}))
        (app / 'Contents/MacOS/WandReceiver').write_text(contents)

    def native_fixture(self, target):
        self.assertTrue(target.resolve().is_relative_to(self.root))
        return Path(tempfile.mkdtemp(prefix='native-', dir=self.root))

    def transaction(self, **overrides):
        values = dict(receiver_stopped=lambda: True, validate_signature=lambda app: None,
                      replacement_directory=self.native_fixture,
                      fallback_parents=(self.root,), applications=(self.applications,))
        values.update(overrides)
        return MODULE.ReceiverReplacement(self.destination, self.journal, **values)

    def text(self):
        return (self.destination / 'Contents/MacOS/WandReceiver').read_text()

    def abandon(self, tx):
        # A terminated installer no longer owns its recorded process lease.
        tx.record['ownerPID'] = 2 ** 30
        tx._save()

    def test_success_removes_only_owned_temporary_files(self):
        with self.transaction() as tx:
            incoming = tx.prepare(self.candidate)
            self.assertFalse(incoming.is_relative_to(self.applications))
            self.assertEqual(incoming.stat().st_dev, self.destination.stat().st_dev)
            parent = incoming.parent.parent
            tx.swap()
            self.assertEqual(self.text(), 'new')
            tx.complete()
        self.assertFalse(parent.exists())
        self.assertFalse(self.journal.exists())
        self.assertTrue(self.candidate.exists())

    def test_activation_failure_restores_old_app(self):
        with self.assertRaisesRegex(ValueError, 'startup failed'):
            with self.transaction() as tx:
                tx.prepare(self.candidate)
                tx.swap()
                raise ValueError('startup failed')
        self.assertEqual(self.text(), 'old')
        self.assertFalse(self.journal.exists())

    def test_second_rename_failure_restores_old_app(self):
        real_rename = Path.rename
        def rename(path, destination):
            if path.name == 'incoming.app':
                raise OSError('injected rename failure')
            return real_rename(path, destination)
        with self.transaction() as tx:
            tx.prepare(self.candidate)
            with self.assertRaisesRegex(OSError, 'rename failure'), patch.object(Path, 'rename', rename):
                tx.swap()
        self.assertEqual(self.text(), 'old')
        self.assertFalse(self.journal.exists())

    def test_prepared_interruption_reconciles_on_next_run(self):
        with self.transaction() as tx:
            stage = tx.prepare(self.candidate).parent
            self.abandon(tx)
        with self.transaction() as tx:
            self.assertEqual(tx.record, {})
        self.assertFalse(stage.exists())
        self.assertEqual(self.text(), 'old')

    def test_swapped_interruption_restores_on_next_run(self):
        with self.transaction() as tx:
            tx.prepare(self.candidate)
            tx.swap()
            self.abandon(tx)
        with self.transaction():
            self.assertEqual(self.text(), 'old')
        self.assertFalse(self.journal.exists())

    def test_interruption_between_renames_restores_on_next_run(self):
        with self.transaction() as tx:
            stage = tx.prepare(self.candidate).parent
            tx.record['phase'] = 'swapping'
            tx._save()
            self.destination.rename(stage / 'outgoing.app')
            self.abandon(tx)
        with self.transaction():
            self.assertEqual(self.text(), 'old')

    def test_interruption_before_first_rename_preserves_installed_app(self):
        with self.transaction() as tx:
            tx.prepare(self.candidate)
            tx.record['phase'] = 'swapping'
            self.abandon(tx)
        with self.transaction():
            self.assertEqual(self.text(), 'old')

    def test_live_owner_is_preserved(self):
        with self.transaction() as tx:
            stage = tx.prepare(self.candidate).parent
        with self.assertRaisesRegex(RuntimeError, 'active transaction'):
            with self.transaction():
                self.fail('Live owner must not be reclaimed')
        self.assertTrue(stage.exists())
        self.assertEqual(self.text(), 'old')

    def test_held_transaction_lock_prevents_second_caller(self):
        with self.transaction() as tx:
            stage = tx.prepare(self.candidate).parent
            with self.assertRaises(BlockingIOError):
                with self.transaction():
                    self.fail('Concurrent caller must not acquire the transaction')
            self.assertTrue(stage.exists())
            tx.recover()
        self.assertEqual(self.text(), 'old')

    def test_caller_cannot_mutate_without_transaction_context(self):
        with self.assertRaisesRegex(RuntimeError, 'transaction context'):
            self.transaction().prepare(self.candidate)
        self.assertEqual(self.text(), 'old')
        self.assertFalse(self.journal.exists())

    def test_foreign_journal_is_preserved(self):
        self.journal.parent.mkdir()
        self.journal.write_text(json.dumps({'ownerPID': 2 ** 30, 'format': 'foreign'}))
        with self.assertRaisesRegex(RuntimeError, 'Foreign transaction journal'):
            with self.transaction():
                self.fail('Foreign state must not be reclaimed')
        self.assertEqual(json.loads(self.journal.read_text())['format'], 'foreign')
        self.assertEqual(self.text(), 'old')

    def test_foreign_stage_file_is_preserved(self):
        with self.transaction() as tx:
            stage = tx.prepare(self.candidate).parent
            tx.swap()
            (stage / 'foreign.txt').write_text('keep')
            self.abandon(tx)
        with self.assertRaisesRegex(RuntimeError, 'foreign staging files'):
            with self.transaction():
                self.fail('Foreign state must not be reclaimed')
        self.assertEqual((stage / 'foreign.txt').read_text(), 'keep')
        self.assertTrue((stage / 'outgoing.app').exists())

    def test_foreign_parent_sibling_is_preserved(self):
        with self.transaction() as tx:
            stage = tx.prepare(self.candidate).parent
            sibling = stage.parent / 'foreign.txt'
            sibling.write_text('keep')
            tx.swap()
            tx.complete()
        self.assertEqual(sibling.read_text(), 'keep')
        self.assertFalse(stage.exists())

    def test_busy_recovery_preserves_recovery_copy(self):
        with self.transaction() as tx:
            stage = tx.prepare(self.candidate).parent
            tx.swap()
            self.abandon(tx)
        with self.assertRaisesRegex(RuntimeError, 'stopped-receiver guard'):
            with self.transaction(receiver_stopped=lambda: False):
                self.fail('Busy receiver must not be replaced')
        self.assertEqual(self.text(), 'new')
        self.assertTrue((stage / 'outgoing.app').exists())

    def test_changed_installed_app_is_preserved(self):
        with self.transaction() as tx:
            tx.prepare(self.candidate)
            tx.swap()
            (self.destination / 'Contents/MacOS/WandReceiver').write_text('foreign')
            self.abandon(tx)
        with self.assertRaisesRegex(RuntimeError, 'changed installed app'):
            with self.transaction():
                self.fail('Newer installed state must be preserved')
        self.assertEqual(self.text(), 'foreign')

    def test_native_failure_uses_unique_safe_same_filesystem_fallback(self):
        def fail(target):
            raise OSError('native request failed')
        with self.transaction(replacement_directory=fail) as tx:
            incoming = tx.prepare(self.candidate)
            self.assertTrue(incoming.resolve().is_relative_to(self.root))
            self.assertFalse(incoming.resolve().is_relative_to(self.applications))
            self.assertEqual(incoming.stat().st_dev, self.destination.stat().st_dev)
            tx.swap()
            tx.complete()

    def test_no_safe_fallback_preserves_installed_app(self):
        def fail(target):
            raise OSError('native request failed')
        with self.transaction(replacement_directory=fail, fallback_parents=(self.applications,)) as tx:
            with self.assertRaisesRegex(RuntimeError, 'No safe same-filesystem'):
                tx.prepare(self.candidate)
        self.assertEqual(self.text(), 'old')

    def test_unwritable_fallback_parent_does_not_hide_usable_parent(self):
        def fail(target):
            raise OSError('native request failed')
        blocked = self.root / 'blocked'
        blocked.mkdir()
        real_mkdtemp = tempfile.mkdtemp
        def mkdtemp(*args, **kwargs):
            if kwargs.get('dir') == blocked:
                raise PermissionError('synthetic unwritable parent')
            return real_mkdtemp(*args, **kwargs)
        with self.transaction(replacement_directory=fail, fallback_parents=(blocked, self.root)) as tx:
            with patch.object(tempfile, 'mkdtemp', mkdtemp):
                tx.prepare(self.candidate)
            tx.swap()
            tx.complete()

    def test_partial_prior_journal_write_does_not_block_recovery(self):
        with self.transaction() as tx:
            tx.prepare(self.candidate)
            partial = self.journal.with_name(self.journal.name + '.' + tx.record['token'] + '.partial')
            partial.write_text('{')
            self.abandon(tx)
        with self.transaction():
            self.assertEqual(self.text(), 'old')
        self.assertEqual(partial.read_text(), '{')  # Unverified remnants are preserved.

    def test_native_directory_inside_applications_is_rejected(self):
        with self.transaction(replacement_directory=lambda target: self.applications) as tx:
            with self.assertRaisesRegex(RuntimeError, 'Native directory is unsafe'):
                tx.prepare(self.candidate)
        self.assertEqual(self.text(), 'old')

    def test_wrong_filesystem_native_directory_is_rejected(self):
        real_stat = Path.stat
        parent = self.native_fixture(self.destination)
        def stat(path, *args, **kwargs):
            result = real_stat(path, *args, **kwargs)
            if path == parent:
                values = list(result)
                values[2] += 1  # Synthetic other-volume device identity.
                return os.stat_result(values)
            return result
        with self.transaction(replacement_directory=lambda target: parent) as tx:
            with patch.object(Path, 'stat', stat), self.assertRaisesRegex(RuntimeError, 'Native directory is unsafe'):
                tx.prepare(self.candidate)
        self.assertEqual(self.text(), 'old')

    def test_cleanup_interruption_after_stage_removal_reconciles(self):
        with self.transaction() as tx:
            stage = tx.prepare(self.candidate).parent
            tx.swap()
            real_rmdir = Path.rmdir
            def rmdir(path):
                real_rmdir(path)
                if path == stage:
                    raise KeyboardInterrupt('simulated termination after stage removal')
            with patch.object(Path, 'rmdir', rmdir), self.assertRaises(KeyboardInterrupt):
                tx.complete()
            self.abandon(tx)
        with self.transaction():
            self.assertEqual(self.text(), 'new')
        self.assertFalse(self.journal.exists())

    def test_candidate_validation_failure_preserves_installed_app(self):
        def fail(app):
            raise ValueError('signature rejected')
        with self.transaction(validate_signature=fail) as tx:
            with self.assertRaisesRegex(ValueError, 'signature rejected'):
                tx.prepare(self.candidate)
        self.assertEqual(self.text(), 'old')
        self.assertFalse(self.journal.exists())

    def test_busy_swap_does_not_move_installed_app(self):
        with self.transaction(receiver_stopped=lambda: False) as tx:
            tx.prepare(self.candidate)
            with self.assertRaisesRegex(RuntimeError, 'stopped before replacement'):
                tx.swap()
            tx.recover()  # Prepared state needs no running-app mutation.
        self.assertEqual(self.text(), 'old')

    def test_first_install_passes_destination_parent_to_native_provider(self):
        import shutil
        shutil.rmtree(self.destination)
        targets = []
        def native(target):
            targets.append(target)
            return self.native_fixture(target)
        with self.transaction(replacement_directory=native) as tx:
            tx.prepare(self.candidate)
            tx.swap()
            tx.complete()
        self.assertEqual(targets, [self.destination.parent])
        self.assertEqual(self.text(), 'new')

    @unittest.skipUnless(platform.system() == 'Darwin', 'Foundation requires macOS')
    def test_actual_foundation_directory_is_outside_applications_on_destination_volume(self):
        # Only requests/removes an empty disposable directory. No real app is touched.
        parent = MODULE._native_directory(self.destination)
        self.addCleanup(lambda: parent.rmdir() if parent.exists() else None)
        tx = self.transaction()
        self.assertTrue(tx._safe_parent(parent))


if __name__ == '__main__':
    unittest.main()
