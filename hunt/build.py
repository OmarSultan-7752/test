#!/usr/bin/env python3
"""Builds hunt/index.html: inlines vendor/three.min.js and every src/*.js (in name order) into shell.html (one self-contained file)."""
import glob, os
here = os.path.dirname(os.path.abspath(__file__))
rd = lambda *p: open(os.path.join(here, *p), encoding='utf-8').read()
shell = rd('shell.html')
for marker in ('/*THREE*/', '/*GAME*/'):
    assert shell.count(marker) == 1, marker
three = rd('vendor', 'three.min.js').replace('</script>', '<\\/script>')
game = '\n'.join(open(f, encoding='utf-8').read() for f in sorted(glob.glob(os.path.join(here, 'src', '*.js'))))
out = shell.replace('/*THREE*/', three).replace('/*GAME*/', game)
open(os.path.join(here, 'index.html'), 'w', encoding='utf-8').write(out)
print('built', len(out), 'bytes from', len(glob.glob(os.path.join(here, 'src', '*.js'))), 'source files')
