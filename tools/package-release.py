"""Builds release/queens_domain.apworld and release/queens_domain_tracker.zip from the repo.
    python tools/package-release.py
"""
import os, zipfile
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = os.path.join(root, 'release'); os.makedirs(out, exist_ok=True)
def pack(src, dst, prefix):
    with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
        for d, dirs, files in os.walk(src):
            dirs[:] = [x for x in dirs if x != '__pycache__']
            for f in files:
                p = os.path.join(d, f); z.write(p, os.path.join(prefix, os.path.relpath(p, src)))
    print(dst, os.path.getsize(dst))
pack(os.path.join(root, 'archipelago', 'queens_domain'), os.path.join(out, 'queens_domain.apworld'), 'queens_domain')
pack(os.path.join(root, 'tracker', 'pack'), os.path.join(out, 'queens_domain_tracker.zip'), '')

# ------------------------------------------------------------------ the player download: everything in one zip
# Mods (without backups), the seed generator page, the tracker bridge, the PopTracker pack, the apworld and the
# install guide. Run tools/build-generator.mjs first so the generator page carries the current world.
import json, subprocess
version = json.load(open(os.path.join(root, 'tracker', 'version.json')))['version']
bundle = os.path.join(out, f'QueensDomainRandomizer-{version}.zip')
MOD_FILES = {'QDRando': ['main.lua', 'assets.lua', 'visuals.lua', 'json.lua'], 'QDRouteLink': ['main.lua']}
BRIDGE_CMD = ('@echo off\r\nrem Feeds PopTracker from a seed made with the seed generator. Leave this window open while you play.\r\n'
              'powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0QDTrackerBridge.ps1" %*\r\npause\r\n')
with zipfile.ZipFile(bundle, 'w', zipfile.ZIP_DEFLATED) as z:
    for mod, files in MOD_FILES.items():
        for f in files:
            z.write(os.path.join(root, 'ue4ss', mod, 'Scripts', f), f'Mods/{mod}/Scripts/{f}')
    z.write(os.path.join(out, "Queens Domain Seed Generator.html"), "Queens Domain Seed Generator.html")
    z.write(os.path.join(root, 'tools', 'QDTrackerBridge.ps1'), 'Tracker Bridge/QDTrackerBridge.ps1')
    z.writestr('Tracker Bridge/QD Tracker Bridge.cmd', BRIDGE_CMD)
    z.write(os.path.join(out, 'queens_domain_tracker.zip'), 'PopTracker/queens_domain_tracker.zip')
    z.write(os.path.join(out, 'queens_domain.apworld'), 'Archipelago/queens_domain.apworld')
    z.write(os.path.join(root, 'docs', 'INSTALL.md'), 'README.md')
print(bundle, os.path.getsize(bundle))
