#!/usr/bin/env python3
"""Write the complete detached release-evidence index. Hash is externally pinned by trusted CI."""
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1])
files=sorted(x for x in root.iterdir() if x.name!='bundle-index.json')
assert files and all(x.is_file() and not x.is_symlink() for x in files), 'Index requires regular files only'
records={f.name:{'bytes':f.stat().st_size,'sha256':hashlib.sha256(f.read_bytes()).hexdigest()} for f in files}
(root/'bundle-index.json').write_text(json.dumps(records,indent=2)+'\n')
