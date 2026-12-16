#!/usr/bin/env python3
"""Make the GitHub Pages copy of the build: dist/index.html plus the shared Trocadero Arcade stats script
(/arcade-stats.js lives on the arcade hub, so it is added only to the Pages page, never to the Claude link's build).
Usage: python3 scripts/pages-copy.py dist/index.html <repo>/index.html"""
import sys
src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()
tag = '<script src="/arcade-stats.js" defer></script>\n'
i = s.rfind('</body>')
assert i >= 0, 'no </body> in the build'
if tag.strip() not in s[i - 200:i]:
    s = s[:i] + tag + s[i:]
open(dst, 'w', encoding='utf-8').write(s)
