#!/usr/bin/env python3
"""Diff two QDProbe save snapshots (or any two probe dumps): python diff_snapshots.py save_01.txt save_02.txt

Shows which properties changed between a snapshot taken before and after a pickup, which is how we
find where the game records collected items, opened chests and unlocks."""
import re
import sys


def load(path):
    props, current = {}, None
    for line in open(path, encoding="utf-8", errors="replace"):
        line = line.rstrip("\n")
        if not line or line.startswith("#"):
            continue
        if not line.startswith(" "):
            current = line.strip()
            continue
        m = re.match(r"\s+(\S+?) \(([^)]*)\) = (.*)", line)
        if m and current:
            props[(current, m.group(1))] = (m.group(2), m.group(3))
    return props


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    a, b = load(sys.argv[1]), load(sys.argv[2])
    changed = [k for k in a.keys() & b.keys() if a[k][1] != b[k][1]]
    added, removed = b.keys() - a.keys(), a.keys() - b.keys()
    for k in sorted(changed):
        print(f"CHANGED {k[0]} :: {k[1]} ({a[k][0]})\n   before: {a[k][1][:300]}\n   after:  {b[k][1][:300]}")
    for k in sorted(added):
        print(f"ADDED   {k[0]} :: {k[1]} = {b[k][1][:300]}")
    for k in sorted(removed):
        print(f"REMOVED {k[0]} :: {k[1]}")
    print(f"\n{len(changed)} changed, {len(added)} added, {len(removed)} removed")


if __name__ == "__main__":
    main()
