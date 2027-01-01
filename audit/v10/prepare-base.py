"""Export the original T122 game for old-save comparison. Never change the active checkout."""
import io
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

BASE = 'b1706ce20262d3c9330061a5fcc50069e0ce8205'
project = Path(__file__).resolve().parents[2]
destination = project / 'work/v10/base'

if destination.exists():
    raise SystemExit('Keep existing work/v10/base. For a fresh export use an empty checkout.')

archive = subprocess.check_output(['git', 'archive', '--format=zip', BASE, 'earth-and-crown'], cwd=project)
destination.parent.mkdir(parents=True, exist_ok=True)
with TemporaryDirectory(dir=destination.parent) as folder:
    temp = Path(folder) / 'snapshot'
    with ZipFile(io.BytesIO(archive)) as files:
        files.extractall(temp)
    temp.rename(destination)
print('T122 baseline', BASE)
