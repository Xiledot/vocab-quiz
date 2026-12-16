"""Validate complete artifacts and only then publish an updated index."""
import hashlib
import json
import re
import sys
from pathlib import Path

files = list(Path("clips").glob("*/*.mp3"))
assert len(files) == int(sys.argv[1]) > 0
manifest = Path("audio/index.json")
index = json.loads(manifest.read_text()) if manifest.exists() else {}
for path in files:
    key = path.stem
    assert re.fullmatch("[a-f0-9]{20}",key) and path.parent.name == key[:2]
    mp3 = path.read_bytes()
    assert 1200 < len(mp3) < 300000 and mp3[0] == 255
    index[key] = hashlib.sha256(mp3).hexdigest()[:10]
    dest = manifest.parent / path.relative_to("clips")
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes(mp3)
manifest.write_text(json.dumps(index,sort_keys=True,separators=(",",":"))+"\n")
print(f"{len(files)} clips processed, {len(index)} total")
