"""Filesystem transaction for the private Receiver installer; never starts or stops apps.

The private caller owns notification, Agent Flow's authoritative idle check, normal
receiver shutdown/startup and installed-runtime verification. This module replaces
the old inline candidate/retained-rollback renames, not those runtime safeguards.
"""
from __future__ import annotations

import fcntl
import hashlib
import json
import os
import plistlib
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Callable


class ReceiverReplacement:
    """Use prepare, then swap while stopped, then complete after runtime checks.

    A failed/abandoned swap needs recovery with the same stopped-receiver guard.
    A journal never authorizes deleting an unknown or changed file.
    """

    def __init__(self, destination: Path, journal: Path, *,
                 receiver_stopped: Callable[[], bool],
                 validate_signature: Callable[[Path], None] | None = None,
                 replacement_directory: Callable[[Path], Path] | None = None,
                 fallback_parents: tuple[Path, ...] | None = None,
                 applications: tuple[Path, ...] = ()) -> None:
        self.destination = destination.absolute()
        self.journal = journal.absolute()
        self.receiver_stopped = receiver_stopped
        self.validate_signature = validate_signature or _verify_signature
        self.replacement_directory = replacement_directory or _native_directory
        self.fallback_parents = (fallback_parents if fallback_parents is not None else
                                 (Path(tempfile.gettempdir()), self.destination.parent.parent))
        self.applications = (Path('/Applications'), Path.home() / 'Applications', *applications)
        self.record: dict = {}
        self.lock = None

    def __enter__(self) -> ReceiverReplacement:
        _require(not self.destination.is_symlink(), 'Installed app cannot be a symlink')
        _require(self.destination.parent.is_dir(), 'Destination parent must exist')
        _require(_outside(self.journal, self.applications), 'Journal must be outside Applications')
        self.journal.parent.mkdir(parents=True, exist_ok=True)
        lock_path = self.journal.with_suffix('.lock')
        _require(not lock_path.is_symlink() and not self.journal.is_symlink(), 'Unsafe journal path')
        self.lock = lock_path.open('a+')
        try:
            fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if self.journal.exists():
                self.record = json.loads(self.journal.read_text())
                _require(self.record.get('ownerPID') != os.getpid() and
                         not _alive(self.record.get('ownerPID')), 'Preserving an active transaction')
                self.recover()
            return self
        except BaseException:
            self.lock.close()
            raise

    def __exit__(self, error_type, error, traceback) -> None:
        # Success is explicit: a normal Python exit alone is not runtime acceptance.
        try:
            if error_type is not None and self.record:
                self.recover()
        finally:
            self.lock.close()

    def prepare(self, candidate: Path) -> Path:
        self._require_lock()
        _require(not self.record, 'Transaction already prepared')
        candidate = candidate.resolve()
        self._validate_bundle(candidate)
        if self.destination.exists():
            self._validate_bundle(self.destination)
        old_hash = _fingerprint(self.destination)
        parent = self._allocate_directory()
        stage = parent / 'receiver.noindex'
        stage.mkdir(mode=0o700)
        token = uuid.uuid4().hex
        self.record = {'format': 'wand-receiver-replacement-v1', 'token': token,
                       'ownerPID': os.getpid(), 'destination': str(self.destination),
                       'stage': str(stage), 'stageInode': stage.stat().st_ino,
                       'parentInode': parent.stat().st_ino,
                       'oldHash': old_hash, 'newHash': None, 'phase': 'preparing'}
        (stage / 'owner.json').write_text(json.dumps({'token': token}))
        self._save()
        try:
            incoming = stage / 'incoming.app'
            shutil.copytree(candidate, incoming, symlinks=True)
            self._validate_bundle(incoming)
            self.record['newHash'] = _fingerprint(incoming)
            _require(self.record['newHash'] == _fingerprint(candidate), 'Candidate changed while staging')
            self.record['phase'] = 'prepared'
            self._save()
            return incoming
        except BaseException:
            self.recover()
            raise

    def swap(self) -> None:
        self._require_lock()
        stage = self._owned_stage()
        _require(self.record['ownerPID'] == os.getpid(), 'Different transaction owner')
        _require(self.record['phase'] == 'prepared', 'Candidate is not prepared')
        _require(self.receiver_stopped(), 'Receiver must be stopped before replacement')
        _require(_fingerprint(self.destination) == self.record['oldHash'], 'Installed app changed')
        _require(_fingerprint(stage / 'incoming.app') == self.record['newHash'], 'Staged app changed')
        self._validate_bundle(stage / 'incoming.app')
        self.record['phase'] = 'swapping'
        self._save()  # Records ownership before either potentially interrupted rename.
        try:
            if self.destination.exists():
                self.destination.rename(stage / 'outgoing.app')
            (stage / 'incoming.app').rename(self.destination)
            self.record['phase'] = 'swapped'
            self._save()
        except BaseException:
            self.recover()
            raise

    def complete(self) -> None:
        """Caller has verified normal startup and the changed installed behavior."""
        self._require_lock()
        stage = self._owned_stage()
        _require(self.record['phase'] == 'swapped', 'No completed swap to accept')
        _require(_fingerprint(self.destination) == self.record['newHash'], 'Installed candidate changed')
        self._validate_bundle(self.destination)
        self._clean(stage)

    def recover(self) -> None:
        """Reconcile exact recorded files; never infer acceptance from presence."""
        self._require_lock()
        if self.record.get('phase') == 'cleaning':
            _require(_fingerprint(self.destination) == self.record['acceptedHash'],
                     'Preserving changed installed app during cleanup')
            self._resume_cleanup()
            return
        stage = self._owned_stage()
        old_hash, new_hash = self.record['oldHash'], self.record['newHash']
        outgoing = stage / 'outgoing.app'
        incoming = stage / 'incoming.app'
        current_hash = _fingerprint(self.destination)
        if not outgoing.exists() and current_hash == old_hash:
            # Interrupted just before the first rename, or after restoration.
            pass
        elif outgoing.exists() or self.record['phase'] in ('swapping', 'swapped'):
            _require(self.receiver_stopped(), 'Recovery waits for the stopped-receiver guard')
            _require(current_hash in (None, new_hash), 'Preserving changed installed app')
            _require(_fingerprint(outgoing) == old_hash, 'Preserving missing or changed recovery copy')
            if current_hash is not None:
                _require(not incoming.exists(), 'Preserving an unexpected incoming copy')
                self.destination.rename(incoming)
            if outgoing.exists():
                outgoing.rename(self.destination)
            _require(_fingerprint(self.destination) == old_hash, 'Restoration did not match')
        else:
            _require(current_hash == old_hash, 'Preserving changed installed app')
        self._clean(stage)

    def _allocate_directory(self) -> Path:
        target = self.destination if self.destination.exists() else self.destination.parent
        try:
            parent = self.replacement_directory(target)
        except (OSError, subprocess.SubprocessError):
            for base in self.fallback_parents:
                if not base.is_dir() or not _outside(base, self.applications):
                    continue
                try:
                    parent = Path(tempfile.mkdtemp(prefix='wand-replacement-', dir=base))
                except OSError:
                    continue
                if self._safe_parent(parent):
                    return parent
                parent.rmdir()  # Only this invocation's newly created empty directory.
            raise RuntimeError('No safe same-filesystem temporary replacement directory')
        _require(self._safe_parent(parent), 'Native directory is unsafe; installed app untouched')
        return parent

    def _safe_parent(self, parent: Path) -> bool:
        return (parent.is_dir() and not parent.is_symlink() and
                _outside(parent, self.applications) and
                parent.stat().st_dev == self.destination.parent.stat().st_dev and
                parent.stat().st_uid == os.getuid())

    def _owned_stage(self) -> Path:
        r = self.record
        _require(r.get('format') == 'wand-receiver-replacement-v1' and
                 r.get('destination') == str(self.destination), 'Foreign transaction journal')
        stage = Path(r['stage'])
        _require(self._safe_parent(stage.parent) and stage.name == 'receiver.noindex' and
                 stage.parent.stat().st_ino == r['parentInode'] and
                 not stage.is_symlink() and stage.stat().st_ino == r['stageInode'], 'Staging ownership changed')
        marker = stage / 'owner.json'
        if marker.exists() or r['phase'] != 'cleaning':
            _require(not marker.is_symlink() and json.loads(marker.read_text()) == {'token': r['token']},
                     'Foreign staging owner')
        _require({p.name for p in stage.iterdir()} <= {'owner.json', 'incoming.app', 'outgoing.app'},
                 'Preserving foreign staging files')
        return stage

    def _clean(self, stage: Path) -> None:
        self._owned_stage()
        for name, expected in [('incoming.app', self.record['newHash']),
                               ('outgoing.app', self.record['oldHash'])]:
            app = stage / name
            if app.exists():
                # A partial initial copy has no accepted hash but is still owned.
                _require((self.record['phase'] == 'preparing' and name == 'incoming.app') or
                         _fingerprint(app) == expected, 'Preserving changed staging copy')
        self.record.update(phase='cleaning', acceptedHash=_fingerprint(self.destination),
                           cleanupHashes={name: _fingerprint(stage / name)
                                          for name in ('incoming.app', 'outgoing.app')})
        self._save()
        self._resume_cleanup()

    def _resume_cleanup(self) -> None:
        r = self.record
        _require(r.get('format') == 'wand-receiver-replacement-v1' and
                 r.get('destination') == str(self.destination), 'Foreign cleanup journal')
        stage = Path(r['stage'])
        if stage.exists():
            self._owned_stage()
            for name, expected in r['cleanupHashes'].items():
                _require(name in ('incoming.app', 'outgoing.app'), 'Foreign cleanup entry')
                if (stage / name).exists():
                    _require(_fingerprint(stage / name) == expected, 'Preserving changed cleanup copy')
                    shutil.rmtree(stage / name)
            (stage / 'owner.json').unlink(missing_ok=True)
            stage.rmdir()
        elif stage.parent.exists():
            _require(self._safe_parent(stage.parent) and stage.name == 'receiver.noindex' and
                     stage.parent.stat().st_ino == r['parentInode'], 'Cleanup parent changed')
        try:
            stage.parent.rmdir()  # Preserve foreign siblings in Apple's directory.
        except OSError:
            pass
        self.journal.unlink()
        self.record = {}

    def _validate_bundle(self, app: Path) -> None:
        _require(app.is_dir() and not app.is_symlink(), 'App must be an ordinary bundle')
        info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
        _require(info.get('CFBundleIdentifier') == 'com.ethansk.wand-receiver' and
                 info.get('CFBundleExecutable') == 'WandReceiver', 'Receiver bundle identity changed')
        self.validate_signature(app)

    def _save(self) -> None:
        # A terminated partial write cannot block the next atomic journal update.
        descriptor, name = tempfile.mkstemp(prefix=self.journal.name + '.' + self.record['token'] + '.',
                                            dir=self.journal.parent)
        temporary = Path(name)
        try:
            with os.fdopen(descriptor, 'w') as f:
                json.dump(self.record, f)
                f.flush()
                os.fsync(f.fileno())
            os.replace(temporary, self.journal)
        finally:
            temporary.unlink(missing_ok=True)

    def _require_lock(self) -> None:
        _require(self.lock is not None and not self.lock.closed,
                 'Use the replacement inside its transaction context')


def _native_directory(target: Path) -> Path:
    # Keep Apple's directory name; only our child has the controlled .noindex name.
    source = '''import Foundation
let url = try FileManager.default.url(for: .itemReplacementDirectory,
    in: .userDomainMask, appropriateFor: URL(fileURLWithPath: CommandLine.arguments[1]), create: true)
print(url.path)
'''
    result = subprocess.run(['/usr/bin/swift', '-e', source, str(target)],
                            check=True, text=True, capture_output=True)
    return Path(result.stdout.strip())


def _verify_signature(app: Path) -> None:
    subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(app)], check=True)
    # Preserve the existing ad-hoc designated requirement used by this receiver.
    subprocess.run(['/usr/bin/codesign', '--verify', '-R',
                    '=identifier "com.ethansk.wand-receiver"', str(app)], check=True)


def _fingerprint(app: Path) -> str | None:
    if not app.exists():
        return None
    _require(app.is_dir() and not app.is_symlink(), 'Unexpected app path')
    digest = hashlib.sha256()
    for path in sorted(app.rglob('*')):
        digest.update(str(path.relative_to(app)).encode() + b'\0')
        if path.is_symlink():
            digest.update(b'link\0' + os.readlink(path).encode())
        elif path.is_file():
            digest.update(b'file\0' + str(path.stat().st_mode & 0o777).encode() + b'\0' + path.read_bytes())
        else:
            digest.update(b'dir\0')
    return digest.hexdigest()


def _outside(path: Path, roots: tuple[Path, ...]) -> bool:
    return all(not path.resolve().is_relative_to(root.resolve()) for root in roots)


def _alive(pid: int | None) -> bool:
    if not isinstance(pid, int) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False


def _require(condition: bool, reason: str) -> None:
    if not condition:
        raise RuntimeError(reason)
