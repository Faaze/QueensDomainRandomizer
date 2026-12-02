"""Read-only dump of a cooked UE4.27 asset's exports as JSON (tagged properties only).

    python tools/uasset.py <pak path without extension | .uasset path> [--export NAME]

Reads straight from the game's .pak through tools/pak.py; nothing is written to the game folder.
Handles the property types this game's data assets use; unknown struct payloads are returned as hex.
"""
import json, struct, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pak import Pak

NATIVE_STRUCTS = {
    'Vector': '<fff', 'Vector2D': '<ff', 'Rotator': '<fff', 'LinearColor': '<ffff', 'Color': '<BBBB',
    'IntPoint': '<ii', 'Quat': '<ffff', 'Guid': '<IIII', 'Vector4': '<ffff', 'IntVector': '<iii',
}


class R:
    def __init__(s, b, p=0): s.b, s.p = b, p
    def u(s, f):
        v = struct.unpack_from(f, s.b, s.p); s.p += struct.calcsize(f); return v if len(v) > 1 else v[0]
    def fstr(s):
        n = s.u('<i')
        if n == 0: return ''
        if n < 0: t = s.b[s.p:s.p - 2 * n].decode('utf-16-le'); s.p += -2 * n; return t.rstrip('\0')
        t = s.b[s.p:s.p + n].decode('utf-8', 'replace'); s.p += n; return t.rstrip('\0')


class Asset:
    def __init__(s, ua, ue):
        r = R(ua)
        tag, legacy, ue3, ue4, lic = r.u('<iiiii')
        ncv = r.u('<i'); r.p += ncv * 20
        s.total = r.u('<i'); r.fstr(); s.flags = r.u('<I')
        ncount, noff = r.u('<ii')
        r.u('<ii')  # gatherable text
        ecount, eoff, icount, ioff = r.u('<iiii')
        rr = R(ua, noff); s.names = []
        for _ in range(ncount): s.names.append(rr.fstr()); rr.p += 4
        rr = R(ua, ioff); s.imports = []
        for _ in range(icount):
            cpkg = s.fname(rr); cls = s.fname(rr); outer = rr.u('<i'); name = s.fname(rr); s.imports.append((cls, name, outer))
        rr = R(ua, eoff); s.exports = []
        for _ in range(ecount):
            cls, sup, tmpl, outer = rr.u('<iiii'); name = s.fname(rr); flags = rr.u('<I')
            size, off = rr.u("<qq"); rr.p += 12 + 16 + 4 + 8 + 20  # bools, guid, pkgflags, bools, preload deps
            s.exports.append({'name': name, 'class': s.ref(cls), 'size': size, 'off': off, 'outer': outer, 'ci': cls, 'tmpl': tmpl, 'sup': sup})
        s.ue = ue

    def fname(s, r):
        i, n = r.u('<ii'); nm = s.names[i] if 0 <= i < len(s.names) else '?%d' % i
        return nm if n == 0 else '%s_%d' % (nm, n - 1)

    def ref(s, i):
        if i < 0: return s.imports[-i - 1][1]
        if i > 0: return s.exports[i - 1]['name'] if i - 1 < len(getattr(s, 'exports', [])) else 'export%d' % i
        return None

    def export_props(s, e):
        r = R(s.ue, e['off'] - s.total)
        return s.props(r, r.p + e['size'])

    def props(s, r, end):
        out = {}
        while r.p < end:
            name = s.fname(r)
            if name == 'None': break
            typ = s.fname(r); size, idx = r.u('<ii'); extra = {}
            if typ == 'StructProperty': extra['struct'] = s.fname(r); r.p += 16
            elif typ == 'BoolProperty': extra['bool'] = r.u('<B')
            elif typ in ('ByteProperty', 'EnumProperty'): extra['enum'] = s.fname(r)
            elif typ in ('ArrayProperty', 'SetProperty'): extra['inner'] = s.fname(r)
            elif typ == 'MapProperty': extra['key'] = s.fname(r); extra['val'] = s.fname(r)
            if r.u('<B'): r.p += 16
            start = r.p
            try: v = s.value(r, typ, size, extra)
            except Exception as ex: v = {'error': str(ex), 'hex': s.ue[start:start + min(size, 64)].hex()}
            r.p = start + size
            out[name if idx == 0 else '%s[%d]' % (name, idx)] = v
        return out

    def value(s, r, typ, size, x):
        if typ == 'FloatProperty': return round(r.u('<f'), 6)
        if typ == 'DoubleProperty': return r.u('<d')
        if typ in ('IntProperty',): return r.u('<i')
        if typ == 'UInt32Property': return r.u('<I')
        if typ == 'Int64Property': return r.u('<q')
        if typ == 'BoolProperty': return bool(x['bool'])
        if typ == 'ByteProperty': return r.u('<B') if size == 1 else s.fname(r)
        if typ == 'EnumProperty': return s.fname(r)
        if typ == 'NameProperty': return s.fname(r)
        if typ == 'StrProperty': return r.fstr()
        if typ in ('ObjectProperty', 'ClassProperty', 'WeakObjectProperty', 'InterfaceProperty'): return s.ref(r.u('<i'))
        if typ in ('SoftObjectProperty', 'SoftClassProperty'): a = s.fname(r); r.fstr(); return a
        if typ == 'TextProperty': return s.text(r)
        if typ == 'StructProperty': return s.struct(r, x['struct'], r.p + size)
        if typ in ('ArrayProperty', 'SetProperty'):
            if typ == 'SetProperty': r.u('<i')
            n = r.u('<i'); inner = x['inner']
            if inner == 'StructProperty':
                s.fname(r); s.fname(r); isz, _ = r.u('<ii'); sn = s.fname(r); r.p += 16; r.u('<B')
                return [s.struct(r, sn, None) for _ in range(n)]
            return [s.value(r, inner, 0, {'bool': 0}) if inner != 'BoolProperty' else bool(r.u('<B')) for _ in range(n)]
        if typ == 'MapProperty':
            rem = r.u('<i')
            for _ in range(rem): s.value(r, x['key'], 0, {})
            n = r.u('<i'); out = {}
            for _ in range(n):
                k = s.mapkey(r, x['key']); v = s.mapval(r, x['val'])
                out[str(k)] = v
            return out
        return {'type': typ, 'hex': s.ue[r.p:r.p + min(size, 48)].hex()}

    def mapkey(s, r, t):
        if t == 'StructProperty': return json.dumps(s.props(r, len(s.ue)))
        if t == 'ByteProperty': return s.fname(r)
        return s.value(r, t, 0, {})

    def mapval(s, r, t):
        if t == 'StructProperty': return s.props(r, len(s.ue))
        if t == 'ByteProperty': return s.fname(r)
        if t == 'BoolProperty': return bool(r.u('<B'))
        return s.value(r, t, 0, {})

    def struct(s, r, sn, end):
        if sn in NATIVE_STRUCTS: return list(r.u(NATIVE_STRUCTS[sn])) if len(NATIVE_STRUCTS[sn]) > 2 else r.u(NATIVE_STRUCTS[sn])
        if sn == 'GameplayTag': return s.fname(r)
        if sn == 'GameplayTagContainer': n = r.u('<i'); return [s.fname(r) for _ in range(n)]
        if sn in ('SoftObjectPath', 'SoftClassPath'): a = s.fname(r); r.fstr(); return a
        return s.props(r, end if end is not None else len(s.ue))

    def text(s, r):
        flags = r.u('<I'); ht = r.u('<b')
        if ht == -1:
            if r.u('<i'): return r.fstr()
            return None
        if ht == 0: ns = r.fstr(); key = r.fstr(); src = r.fstr(); return src
        return {'textHistory': ht}


def load(P, path):
    base = path.rsplit('.', 1)[0] if path.endswith(('.uasset', '.uexp')) else path
    return Asset(P.read(base + '.uasset'), P.read(base + '.uexp'))


if __name__ == '__main__':
    P = Pak(); a = load(P, sys.argv[1])
    want = sys.argv[sys.argv.index('--export') + 1] if '--export' in sys.argv else None
    out = {}
    for e in a.exports:
        if want and e['name'] != want: continue
        out[e['name'] + ' (' + str(e['class']) + ')'] = a.export_props(e)
    print(json.dumps(out, indent=1, default=str))
