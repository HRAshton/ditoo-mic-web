"""Generate vectors from a separately checked-out pinned reference SDK."""
import json
from ditoo_mic import COMMAND_SPECS, build_feature

def value(arg, edge):
    if arg.choices:
        return arg.choices[-1 if edge else 0]
    if arg.kind is int:
        return arg.maximum if edge else arg.minimum
    return {"when": "2026-12-28T14:02:03",
            "points_json": '[[-5,"01d"],[2,"13n"]]',
            "title": "Hi", "text": "Hello", "name": "Ditoo"}.get(arg.name, "A")

result = []
for name, spec in sorted(COMMAND_SPECS.items()):
    for edge in (False, True):
        args = [value(a, edge) for a in spec.args]
        for model in ("DitooMic", "DitooMic5"):
            frame, query = build_feature(name, *args, model=model)
            result.append({"name": name, "model": model, "args": args,
                           "hex": frame.encode().hex(), "query": query})
# All flag combinations, not only the all-zero/all-one boundaries: wire order
# differs from the public argument order.
from itertools import product
for model in ("DitooMic", "DitooMic5"):
    for flags in product((0, 1), repeat=3):
        args = [*flags, 6]
        frame, query = build_feature("karaoke-set", *args, model=model)
        result.append({"name": "karaoke-set", "model": model, "args": args,
                       "hex": frame.encode().hex(), "query": query})
print(json.dumps(result))
