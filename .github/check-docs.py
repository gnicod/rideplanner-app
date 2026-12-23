"""Check reachable Markdown history, tracked documentation and Markdown shipped in dependency archives."""
from pathlib import Path
import re
import subprocess
import tarfile

internal = re.compile(
    r'(?i)(?:^|/)(?:\.claude|\.codex|council|internal|private|runbooks?)(?:/|[.\-_])'
    r'|(?:^|/)(?:agents|claude|rtk|todo|backlog|handoff)\.md$'
    r'|/(?:home|Users)/[\w.-]+/|\b(?:founder|council)\s*:'
    r'|\.claude/|\.codex/|github\.com/gnicod/(?:rideplanner|terrae)-internal\b',
    re.MULTILINE,
)
markdown = re.compile(r'\.(?:mdx?|markdown|mkd|mdown)$', re.I)
errors = []


def check(name, data):
    if internal.search(name) or internal.search(data.decode('utf-8')):
        errors.append(name)


for entry in subprocess.check_output(['git', 'ls-files', '-z']).decode().split('\0'):
    if markdown.search(entry):
        check(entry, Path(entry).read_bytes())
    elif entry.endswith(('.tgz', '.tar.gz')):
        with tarfile.open(entry) as archive:
            for member in archive:
                if member.isfile() and markdown.search(member.name):
                    check(entry + '/' + member.name, archive.extractfile(member).read())

# Also catch notes removed in a later commit or retained on another branch.
# CI uses a full checkout. Disable rename detection so every new path is checked.
records = subprocess.check_output([
    'git', 'log', '--all', '--full-history', '-m', '--raw', '--no-abbrev',
    '--no-renames', '--format=', '--diff-filter=AMT', '-z', '--',
    *[':(icase)*.' + ext for ext in ('md', 'mdx', 'markdown', 'mkd', 'mdown')],
]).split(b'\0')
seen = set()
for meta, filename in zip(records[::2], records[1::2]):
    blob = meta.split()[3]
    if (blob, filename) in seen or meta.split()[1] == b'160000':
        continue
    seen.add((blob, filename))
    check(blob[:10].decode() + '/' + filename.decode(),
          subprocess.check_output(['git', 'cat-file', 'blob', blob]))

if errors:
    raise SystemExit('Review internal documentation in ' + ', '.join(errors))
