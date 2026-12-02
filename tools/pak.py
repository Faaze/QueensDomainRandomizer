"""Minimal read-only reader for the game's UE4.27 .pak (version 11, uncompressed, unencrypted).

    python tools/pak.py list [substring]          list files whose path contains substring
    python tools/pak.py get <path> <outdir>       extract one file (and its .uexp/.ubulk siblings)

Nothing in the game folder is written.
"""
import os, struct, sys

PAK = os.environ.get('QD_PAK') or os.path.expanduser('~/mnt/QueensDomain/QueensDomain/Content/Paks/QueensDomain-WindowsNoEditor.pak')


def fstr(b, p):
    n = struct.unpack_from('<i', b, p)[0]; p += 4
    if n == 0: return '', p
    if n < 0:
        n = -n; s = b[p:p + 2 * n].decode('utf-16-le').rstrip('\0'); return s, p + 2 * n
    s = b[p:p + n].decode('utf-8', 'replace').rstrip('\0'); return s, p + n


class Pak:
    def __init__(self, path=PAK):
        self.f = open(path, 'rb'); sz = os.path.getsize(path)
        self.f.seek(sz - 221); t = self.f.read(221)
        i = t.find(b'\xe1\x12\x6f\x5a')
        _, ver, ioff, isz = struct.unpack_from('<IIqq', t, i)
        self.f.seek(ioff); ix = self.f.read(isz)
        mount, p = fstr(ix, 0)
        n, seed = struct.unpack_from('<iQ', ix, p); p += 12
        has_ph = struct.unpack_from('<i', ix, p)[0]; p += 4
        if has_ph: p += 8 + 8 + 20
        has_fd = struct.unpack_from('<i', ix, p)[0]; p += 4
        fd_off, fd_sz = struct.unpack_from('<qq', ix, p); p += 16 + 20
        enc_sz = struct.unpack_from('<i', ix, p)[0]; p += 4
        self.enc = ix[p:p + enc_sz]
        self.f.seek(fd_off); fd = self.f.read(fd_sz)
        q = 0; nd = struct.unpack_from('<i', fd, q)[0]; q += 4
        self.files = {}
        for _ in range(nd):
            d, q = fstr(fd, q)
            nf = struct.unpack_from('<i', fd, q)[0]; q += 4
            for _ in range(nf):
                fn, q = fstr(fd, q)
                eo = struct.unpack_from('<i', fd, q)[0]; q += 4
                self.files[(mount + d + fn).replace('../../../', '')] = eo

    def entry(self, eo):
        b = self.enc; v = struct.unpack_from('<I', b, eo)[0]; p = eo + 4
        if v & (1 << 31): off = struct.unpack_from('<I', b, p)[0]; p += 4
        else: off = struct.unpack_from('<Q', b, p)[0]; p += 8
        if v & (1 << 30): usz = struct.unpack_from('<I', b, p)[0]; p += 4
        else: usz = struct.unpack_from('<Q', b, p)[0]; p += 8
        comp = (v >> 23) & 0x3f
        if comp: raise ValueError('compressed entry not supported')
        return off, usz

    def read(self, path):
        off, usz = self.entry(self.files[path])
        self.f.seek(off)
        hdr = self.f.read(53)  # serialized FPakEntry before the data (uncompressed): 8+8+8+4+20+1+4
        return self.f.read(usz)


if __name__ == '__main__':
    P = Pak()
    if sys.argv[1] == 'list':
        s = (sys.argv[2] if len(sys.argv) > 2 else '').lower()
        for k in sorted(P.files):
            if s in k.lower(): print(k)
    elif sys.argv[1] == 'get':
        base = sys.argv[2].rsplit('.', 1)[0]; out = sys.argv[3]; os.makedirs(out, exist_ok=True)
        for ext in ('.uasset', '.uexp', '.ubulk'):
            k = base + ext
            if k in P.files:
                open(os.path.join(out, os.path.basename(k)), 'wb').write(P.read(k)); print('wrote', k)
