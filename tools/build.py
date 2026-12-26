"""Build a standalone Windows executable or a portable folder."""
import argparse
from importlib.metadata import distributions
from importlib.util import find_spec
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def notices(target):
    with target.open('w', encoding='utf-8') as out:
        for path in [ROOT / 'THIRD_PARTY.md', ROOT / 'web/vendor/THREE-LICENSE.txt']:
            print(path.read_text(encoding='utf-8'), file=out)
        for dist in sorted(distributions(), key=lambda d: d.name.lower()):
            if dist.name.lower() not in {
                'numpy', 'pyaudiowpatch', 'winrt-runtime', 'yandex-music', 'requests',
                'certifi', 'idna', 'urllib3', 'typing_extensions', 'pysocks', 'charset-normalizer',
            } and not dist.name.lower().startswith('winrt-windows.'):
                continue
            for entry in dist.files or []:
                if '.dist-info/' in str(entry) and entry.name.upper().startswith(('LICENSE','NOTICE','COPYING')):
                    print(f'\n---- {dist.name} {dist.version} / {entry.name} ----\n', file=out)
                    print(entry.locate().read_text(encoding='utf-8',errors='replace'), file=out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--onefile', action='store_true', help='Bundle the assets and runtime into the EXE')
    single = parser.parse_args().onefile
    if sys.platform != 'win32':
        raise SystemExit('The desktop app requires Windows.')
    output = ROOT / 'dist' / ('EXO-AI-2.1.0-win-x64.exe' if single else 'ECHO')
    if output.exists():
        raise SystemExit(f'Move {output} aside before rebuilding.')
    if not (ROOT / 'speech/am/final.mdl').is_file():
        raise SystemExit('Install the speech model with tools/speech_model.py before building.')
    spec = find_spec('vosk')
    if not spec or not spec.origin:
        raise SystemExit('Install requirements-build.txt in the active environment.')
    dlls = Path(spec.origin).parent
    if not (dlls / 'libvosk.dll').is_file():
        raise SystemExit('Vosk Windows DLLs not found.')

    work = ROOT / 'build'
    work.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=work) as temporary:
        args = [
            sys.executable, '-m', 'PyInstaller', '--onefile' if single else '--onedir', '--windowed',
            '--name', 'ECHO', '--icon', str(ROOT / 'web/echo.ico'),
            '--distpath', temporary, '--workpath', str(work), '--specpath', str(work),
            '--collect-all', 'winrt', '--collect-all', 'certifi',
            '--exclude-module', 'vosk', '--exclude-module', 'yandex_music.ynison',
            '--exclude-module', 'pytest', '--exclude-module', 'tkinter',
        ]
        notice_file = Path(temporary) / 'THIRD-PARTY-NOTICES.txt'
        notices(notice_file)
        if single:
            for folder in ('web', 'speech'):
                args.extend(['--add-data', f'{ROOT / folder};{folder}'])
            args.extend(['--add-data', f'{notice_file};.'])
            for file in dlls.glob('*.dll'):
                args.extend(['--add-binary', f'{file};lib/vosk'])
        else:
            args.extend(['--contents-directory', 'runtime'])
        # Some Windows Python distributions load extra trust data from beside ssl.py.
        import ssl
        trust = Path(ssl.__file__).with_name('codex-rejected-cas.pem')
        if trust.is_file():
            args.extend(['--add-data', f'{trust};.'])
        subprocess.run([*args, str(ROOT / 'hall.py')], cwd=ROOT, check=True)

        output.parent.mkdir(exist_ok=True)
        if single:
            shutil.copy2(notice_file, output.parent / notice_file.name)
            (Path(temporary) / 'ECHO.exe').rename(output)
            print(f'Built {output}')
            return
        app = Path(temporary) / 'ECHO'
        (app / 'ECHO.exe').rename(app / 'ЭХО.exe')
        for folder in ('web', 'speech'):
            shutil.copytree(ROOT / folder, app / folder, ignore=shutil.ignore_patterns('__pycache__'))
        voice = app / 'lib' / 'vosk'
        voice.mkdir(parents=True)
        for file in dlls.glob('*.dll'):
            shutil.copy2(file, voice)
        (app / 'lyrics').mkdir()
        shutil.copy2(ROOT / 'Как играть.txt', app)
        shutil.copy2(notice_file, app / notice_file.name)
        app.rename(output)
    print(f'Built {output}')


if __name__ == '__main__':
    main()
