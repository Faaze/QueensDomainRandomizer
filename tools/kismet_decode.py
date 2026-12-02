import json, sys
def nm(o):
    if o is None: return "None"
    if isinstance(o, dict):
        if "Property" in o and isinstance(o["Property"], dict): return o["Property"].get("Name")
        if "ObjectName" in o: return o["ObjectName"].split("'")[1] if "'" in o["ObjectName"] else o["ObjectName"]
        if "Name" in o: return o["Name"]
    return str(o)
def ex(e):
    if e is None: return ""
    t = e.get("Token", "?")
    T = t.replace("EX_", "")
    if t in ("EX_LocalVariable","EX_InstanceVariable","EX_LocalOutVariable","EX_DefaultVariable"): return nm(e.get("Variable"))
    if t in ("EX_IntConst","EX_FloatConst","EX_ByteConst","EX_IntConstByte"): return str(e.get("Value"))
    if t == "EX_StringConst" or t=="EX_UnicodeStringConst": return repr(e.get("Value"))
    if t == "EX_NameConst": return "N'%s'" % e.get("Value")
    if t == "EX_TextConst": return "T'%s'" % json.dumps(e.get("Value"))[:60]
    if t == "EX_ObjectConst": return "Obj(%s)" % nm(e.get("Value"))
    if t in ("EX_True","EX_False","EX_Self","EX_NoObject","EX_Nothing"): return T
    if t in ("EX_FinalFunction","EX_LocalFinalFunction","EX_VirtualFunction","EX_LocalVirtualFunction","EX_CallMath"):
        f = e.get("Function") or e.get("VirtualFunctionName")
        return "%s(%s)" % (nm(f) if isinstance(f, dict) else f, ", ".join(ex(p) for p in e.get("Parameters", [])))
    if t == "EX_Context" or t=="EX_Context_FailSilent":
        return "%s.%s" % (ex(e.get("ObjectExpression")), ex(e.get("ContextExpression")))
    if t in ("EX_Let","EX_LetObj","EX_LetBool","EX_LetWeakObjPtr","EX_LetValueOnPersistentFrame","EX_LetDelegate","EX_LetMulticastDelegate"):
        d = e.get("Variable") or e.get("DestinationProperty")
        dst = ex(d) if isinstance(d, dict) and "Token" in d else nm(d)
        return "%s = %s" % (dst, ex(e.get("Expression") or e.get("AssignmentExpression")))
    if t in ("EX_DynamicCast","EX_MetaCast","EX_ObjToInterfaceCast","EX_CrossInterfaceCast","EX_InterfaceToObjCast"):
        return "Cast<%s>(%s)" % (nm(e.get("ClassPtr")), ex(e.get("Target")))
    if t == "EX_Jump": return "goto %s" % e.get("CodeOffset")
    if t == "EX_JumpIfNot": return "if not (%s) goto %s" % (ex(e.get("BooleanExpression")), e.get("CodeOffset"))
    if t == "EX_PushExecutionFlow": return "push %s" % e.get("PushingAddress")
    if t == "EX_PopExecutionFlow": return "pop"
    if t == "EX_PopExecutionFlowIfNot": return "if not (%s) pop" % ex(e.get("BooleanExpression"))
    if t == "EX_ComputedJump": return "goto computed(%s)" % ex(e.get("CodeOffsetExpression"))
    if t == "EX_Return": return "return %s" % ex(e.get("ReturnExpression") or e.get("Expression"))
    if t == "EX_StructConst": return "%s{%s}" % (nm(e.get("Struct")), ", ".join(ex(p) for p in e.get("Properties", [])))
    if t == "EX_SetArray": return "%s = [%s]" % (ex(e.get("AssigningProperty")), ", ".join(ex(p) for p in e.get("Elements", [])))
    if t == "EX_ArrayConst": return "[%s]" % ", ".join(ex(p) for p in e.get("Elements", []))
    if t == "EX_StructMemberContext": return "%s.%s" % (ex(e.get("StructExpression")), nm(e.get("Property")))
    if t == "EX_InstanceDelegate": return "Delegate(%s)" % e.get("FunctionName")
    if t == "EX_BindDelegate": return "Bind(%s, %s, %s)" % (e.get("FunctionName"), ex(e.get("Delegate")), ex(e.get("ObjectTerm")))
    if t == "EX_SoftObjectConst": return "Soft(%s)" % ex(e.get("Value"))
    if t == "EX_PrimitiveCast": return "Cast(%s)" % ex(e.get("Target"))
    if t == "EX_SwitchValue": return "switch(%s)" % ex(e.get("IndexTerm"))
    if t in ("EX_EndOfScript","EX_Tracepoint","EX_WireTracepoint"): return T
    return T + json.dumps({k: v for k, v in e.items() if k not in ("Token", "StatementIndex")})[:200]
d = json.load(open(sys.argv[1]))
fn = sys.argv[2]; start = int(sys.argv[3]) if len(sys.argv) > 3 else None; count = int(sys.argv[4]) if len(sys.argv) > 4 else 60
for x in d:
    if x.get("Name") == fn:
        bc = x.get("ScriptBytecode", [])
        i0 = 0
        if start is not None:
            for i, s in enumerate(bc):
                if s.get("StatementIndex") == start: i0 = i; break
        for s in bc[i0:i0 + count]:
            print("%6s  %s" % (s.get("StatementIndex"), ex(s)))
