"""Read-only Kismet (blueprint bytecode) disassembler for cooked UE4.27 assets read through tools/pak.py.

    python tools/kismet.py <asset path without extension> [function name]

Prints one statement per line, prefixed with its in-memory offset (the numbers jumps refer to).
"""
import struct, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pak import Pak
from uasset import load, R

MATH = {'KismetMathLibrary', 'KismetSystemLibrary', 'GameplayStatics', 'KismetArrayLibrary'}


class Dis:
    def __init__(s, a, b):
        s.a, s.b, s.p, s.m = a, b, 0, 0  # p: serialized pos, m: in-memory offset

    def u(s, f, mem=None):
        v = struct.unpack_from(f, s.b, s.p); n = struct.calcsize(f); s.p += n; s.m += mem if mem is not None else n
        return v if len(v) > 1 else v[0]

    def name(s):
        i, n = struct.unpack_from('<ii', s.b, s.p); s.p += 8; s.m += 12
        nm = s.a.names[i] if 0 <= i < len(s.a.names) else '?'
        return nm if n == 0 else '%s_%d' % (nm, n - 1)

    def obj(s):
        i = struct.unpack_from('<i', s.b, s.p)[0]; s.p += 4; s.m += 8
        return s.a.ref(i) or 'None'

    def field(s):
        n = struct.unpack_from('<i', s.b, s.p)[0]; s.p += 4
        parts = [s.a.fname(R(s.b, s.p + 8 * k)) for k in range(n)]; s.p += 8 * n
        s.p += 4  # owner
        s.m += 8
        return '.'.join(parts) or 'None'

    def params(s):
        out = []
        while True:
            if s.b[s.p] == 0x16: s.p += 1; s.m += 1; break
            out.append(s.expr())
        return out

    def until(s, tok):
        out = []
        while s.b[s.p] != tok: out.append(s.expr())
        s.p += 1; s.m += 1
        return out

    def expr(s):
        t = s.b[s.p]; s.p += 1; s.m += 1
        if t in (0x00, 0x01, 0x02, 0x48): return s.field()
        if t == 0x6C: return s.field()
        if t == 0x04: return 'return ' + s.expr()
        if t == 0x06: return 'goto %d' % s.u('<I')
        if t == 0x07: o = s.u('<I'); return 'if not (%s) goto %d' % (s.expr(), o)
        if t == 0x09: s.u('<H'); s.u('<B'); return 'assert(%s)' % s.expr()
        if t == 0x0B: return 'Nothing'
        if t == 0x0F: s.field(); v = s.expr(); return '%s = %s' % (v, s.expr())
        if t in (0x12, 0x19, 0x1A, 0x51) and t != 0x51:
            o = s.expr(); s.u('<I'); s.field(); return '%s.%s' % (o, s.expr())
        if t == 0x51: return s.expr()
        if t == 0x13: c = s.obj(); return 'MetaCast<%s>(%s)' % (c, s.expr())
        if t in (0x14, 0x43, 0x44, 0x5F, 0x60): v = s.expr(); return '%s = %s' % (v, s.expr())
        if t == 0x15: return 'EndParm'
        if t == 0x17: return 'Self'
        if t == 0x18: s.u('<I'); return s.expr()
        if t in (0x1B, 0x45): f = s.name(); return '%s(%s)' % (f, ', '.join(s.params()))
        if t in (0x1C, 0x46, 0x68): f = s.obj(); return '%s(%s)' % (f, ', '.join(s.params()))
        if t == 0x63: f = s.obj(); return 'Broadcast %s(%s)' % (f, ', '.join(s.params()))
        if t == 0x1D: return str(s.u('<i'))
        if t == 0x1E: return '%g' % s.u('<f')
        if t == 0x1F:
            e = s.b.index(b'\0', s.p); v = s.b[s.p:e].decode('latin1'); s.m += e + 1 - s.p; s.p = e + 1; return repr(v)
        if t == 0x34:
            e = s.p
            while s.b[e:e + 2] != b'\0\0': e += 2
            v = s.b[s.p:e].decode('utf-16-le'); s.m += e + 2 - s.p; s.p = e + 2; return repr(v)
        if t == 0x20: return 'Obj(%s)' % s.obj()
        if t == 0x21: return "N'%s'" % s.name()
        if t in (0x22, 0x23): return 'Vec(%g,%g,%g)' % s.u('<fff')
        if t == 0x2B: s.u('<10f'); return 'Transform(...)'
        if t == 0x24: return str(s.u('<B'))
        if t == 0x2C: return str(s.u('<B'))
        if t == 0x25: return '0'
        if t == 0x26: return '1'
        if t == 0x27: return 'True'
        if t == 0x28: return 'False'
        if t in (0x2A, 0x2D): return 'None'
        if t == 0x29:
            k = s.u('<B')
            if k == 0: return "T''"
            if k == 1: a = s.expr(); b = s.expr(); c = s.expr(); return 'T(%s)' % c
            if k in (2, 3): return 'T(%s)' % s.expr()
            if k == 4: s.obj(); a = s.expr(); b = s.expr(); return 'T(%s,%s)' % (a, b)
            return 'T?'
        if t in (0x2E, 0x52, 0x54, 0x55): c = s.obj(); return 'Cast<%s>(%s)' % (c, s.expr())
        if t == 0x2F: st = s.obj(); s.u('<i'); return '%s{%s}' % (st, ', '.join(s.until(0x30)))
        if t == 0x31: v = s.expr(); return '%s = [%s]' % (v, ', '.join(s.until(0x32)))
        if t == 0x33: return 'Prop(%s)' % s.field()
        if t == 0x35: return str(s.u('<q'))
        if t == 0x36: return str(s.u('<Q'))
        if t == 0x38: s.u('<B'); return 'Cast(%s)' % s.expr()
        if t in (0x39, 0x3B): v = s.expr(); s.u('<i'); return '%s = {%s}' % (v, ', '.join(s.until(0x3A if t == 0x39 else 0x3C)))
        if t == 0x3D: s.field(); s.u('<i'); return '{%s}' % ', '.join(s.until(0x3E))
        if t == 0x3F: s.field(); s.field(); s.u('<i'); return '{%s}' % ', '.join(s.until(0x40))
        if t == 0x42: f = s.field(); return '%s.%s' % (s.expr(), f)
        if t == 0x4B: return 'Delegate(%s)' % s.name()
        if t == 0x4C: return 'push %d' % s.u('<I')
        if t == 0x4D: return 'pop'
        if t == 0x4E: return 'goto computed(%s)' % s.expr()
        if t == 0x4F: return 'if not (%s) pop' % s.expr()
        if t in (0x50, 0x5A, 0x5E): return 'trace'
        if t == 0x53: return 'EndOfScript'
        if t == 0x5B: return 'Offset(%d)' % s.u('<I')
        if t in (0x5C, 0x62): a = s.expr(); return '%s += %s' % (a, s.expr())
        if t == 0x5D: return 'clear %s' % s.expr()
        if t == 0x61: f = s.name(); a = s.expr(); b = s.expr(); return 'Bind(%s,%s,%s)' % (f, a, b)
        if t == 0x64: f = s.field(); return '%s = %s' % (f, s.expr())
        if t == 0x65: s.field(); s.u('<i'); return '[%s]' % ', '.join(s.until(0x66))
        if t == 0x67: return 'Soft(%s)' % s.expr()
        if t == 0x69:
            n = s.u('<H'); s.u('<I'); idx = s.expr(); cases = []
            for _ in range(n): k = s.expr(); s.u('<I'); cases.append('%s:%s' % (k, s.expr()))
            return 'switch(%s){%s; default:%s}' % (idx, ', '.join(cases), s.expr())
        if t == 0x6A: s.u('<B'); return 'instr'
        if t == 0x6B: a = s.expr(); return '%s[%s]' % (a, s.expr())
        if t == 0x6D: return 'FieldPath(%s)' % s.expr()
        raise ValueError('token 0x%02x at %d' % (t, s.p - 1))


def script_of(a, e):
    data = a.ue[e['off'] - a.total: e['off'] - a.total + e['size']]
    end = len(data)
    for p in range(end - 8, 3, -1):  # last match: the storage-size int sits right before the script
        n = struct.unpack_from('<i', data, p)[0]
        # UStruct: <memory size><storage size><script>, then UFunction: FunctionFlags, [RepOffset], EventGraph ptr+offset
        if n > 0 and (end - (p + 4 + n)) in (12, 14) and data[p + 3 + n] == 0x53:
            return data[p + 4:p + 4 + n]
    return None


def disasm(a, e):
    b = script_of(a, e)
    if b is None: return ['(no script)']
    d = Dis(a, b); out = []
    while d.p < len(b):
        m = d.m
        try: out.append('%6d  %s' % (m, d.expr()))
        except Exception as ex: out.append('%6d  !! %s' % (m, ex)); break
    return out


if __name__ == '__main__':
    P = Pak(); a = load(P, sys.argv[1])
    want = sys.argv[2] if len(sys.argv) > 2 else None
    for e in a.exports:
        if str(e['class']) != 'Function' or (want and e['name'] != want): continue
        print('#### ' + e['name'])
        for l in disasm(a, e): print(l)
