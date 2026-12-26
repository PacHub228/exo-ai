"""Install the optional Russian speech model. Accept an offline ZIP as well."""
import argparse
import hashlib
from pathlib import Path
import shutil
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MODEL = 'vosk-model-small-ru-0.22'
URL = f'https://alphacephei.com/vosk/models/{MODEL}.zip'
SHA256 = '961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4'


def install(archive=None):
    target = ROOT / 'speech'
    if (target / 'am/final.mdl').is_file() and (target / 'graph/HCLr.fst').is_file():
        print('Speech model already installed.')
        return
    if target.exists() and any(target.iterdir()):
        raise SystemExit('Incomplete speech folder. Move it aside before installing the model.')
    with tempfile.TemporaryDirectory(dir=ROOT) as folder:
        work = Path(folder)
        if archive is None:
            archive = work / f'{MODEL}.zip'
            print(f'Downloading {MODEL} from alphacephei.com ...', flush=True)
            with urllib.request.urlopen(URL, timeout=120) as source, archive.open('wb') as out:
                shutil.copyfileobj(source, out)
        with archive.open('rb') as stream:
            if hashlib.file_digest(stream, 'sha256').hexdigest() != SHA256:
                raise SystemExit('Unexpected speech model checksum. Installation stopped.')
        with zipfile.ZipFile(archive) as model:
            model.extractall(work)
        if target.is_dir():
            target.rmdir()  # succeeds only if empty
        (work / MODEL).rename(target)
    print('Speech model installed.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', nargs='?', type=Path, help='Path to an existing ZIP (optional)')
    install(parser.parse_args().archive)
