#!/usr/bin/env python3
"""Concatenates throne/src/*.js into the single-file game throne/index.html."""
import glob, os
here = os.path.dirname(os.path.abspath(__file__))
shell = open(os.path.join(here, 'shell.html'), encoding='utf-8').read()
js = '\n'.join(open(f, encoding='utf-8').read() for f in sorted(glob.glob(os.path.join(here, 'src', '*.js'))))
assert '/*SCRIPT*/' in shell
out = shell.replace('/*SCRIPT*/', js)
open(os.path.join(here, 'index.html'), 'w', encoding='utf-8').write(out)
print('built', len(out), 'bytes')
