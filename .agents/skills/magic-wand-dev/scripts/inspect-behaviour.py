#!/usr/bin/env python3
"""Read and verify private Magic Wand references. Never records or writes files."""
import argparse
import hashlib
import json
from pathlib import Path


def inspect(library, commit=None, receiver=None, verify=False):
    results = []
    for path in sorted((library / 'Magic Wand').rglob('manifest.json')):
        value = json.loads(path.read_text())
        commits = [value.get('installedSourceCommit'), value.get('pointerSourceCommit'),
                   *value.get('relatedCommits', [])]
        if commit and not any(isinstance(c, str) and c == commit for c in commits):
            continue
        version = value.get('receiver', '')
        build = value.get('receiverBuild')
        if receiver and str(build) != receiver and f'({receiver})' not in str(version) and receiver != str(version):
            continue
        errors = []
        if verify:
            for name, record in value.get('raw', {}).items():
                target = (path.parent / name).resolve()
                if not target.is_relative_to(path.parent.resolve()):
                    errors.append(f'{name}: outside reference')
                    continue
                if not target.is_file():
                    errors.append(f'{name}: missing')
                    continue
                data = target.read_bytes()
                if len(data) != record.get('bytes') or hashlib.sha256(data).hexdigest() != record.get('sha256'):
                    errors.append(f'{name}: size or hash mismatch')
        results.append({'name': value.get('name'), 'manifest': str(path),
                        'receiver': version, 'firmware': value.get('firmware'),
                        'installedSourceCommit': value.get('installedSourceCommit'),
                        'relatedCommits': value.get('relatedCommits', []),
                        'labelStatus': value.get('labelStatus'), 'errors': errors})
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--library', type=Path, default=Path.home() / 'Documents/Agent References')
    parser.add_argument('--commit')
    parser.add_argument('--receiver')
    parser.add_argument('--verify', action='store_true')
    args = parser.parse_args()
    if not (args.library / 'Magic Wand').is_dir():
        parser.error('Magic Wand reference library is missing')
    results = inspect(args.library, args.commit, args.receiver, args.verify)
    print(json.dumps(results, indent=2))
    return int(not results or any(r['errors'] for r in results))


if __name__ == '__main__':
    raise SystemExit(main())
