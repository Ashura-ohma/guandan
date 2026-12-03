#!/usr/bin/env python3
"""Compare installed payloads independently of APK signing metadata."""
import argparse, hashlib, re
from zipfile import ZipFile

SIGNATURE_ENTRY = re.compile(r'META-INF/(?:MANIFEST\.MF|[A-Z0-9_-]{1,16}\.(?:SF|RSA|DSA|EC))')

def payload(apk):
    with ZipFile(apk) as z:
        names=z.namelist()
        assert len(names)==len(set(names)), 'Duplicate APK entries'
        assert z.testzip() is None, 'Bad APK ZIP'
        records={n: hashlib.sha256(z.read(n)).hexdigest() for n in names if not SIGNATURE_ENTRY.fullmatch(n)}
        assert {'classes.dex', 'AndroidManifest.xml', 'resources.arsc'} <= set(records), 'Missing compiled Android files'
        return records

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('ci_apk');p.add_argument('release_apk');a=p.parse_args()
    old,new=payload(a.ci_apk),payload(a.release_apk)
    diff=set(old)^set(new)|{k for k in set(old)&set(new) if old[k]!=new[k]}
    assert not diff, 'Different non-signature APK payload: '+', '.join(sorted(diff))
    print(f'PASS: all {len(old)} non-signature APK entries are byte-identical; actual installed signatures differ and are verified separately')
