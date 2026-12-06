# Extents wave 5b report

## Targets

- `transylvania`: built as a 108,614 km2, one-part polygon from Cliopatria (Seshat Global History Databank), Principality of Transylvania, year 1662, dataset layer 1662-1669.
- `bohemia`: built as an 80,900 km2, one-part polygon from Cliopatria (Seshat Global History Databank), Duchy of Bohemia, year 1000, dataset layer 1000-1002.
- `manchuria`: skipped because Cliopatria has no Manchuria entry and CShapes supplies state boundaries rather than a named Manchuria regional polygon.
- `anatolia`: skipped because Cliopatria has no Anatolia or Asia Minor entry and CShapes supplies state boundaries rather than an Asian Turkey polygon east of the Bosphorus and Dardanelles.

## Processing

Both built targets use the wave-2 Cliopatria treatment: four-decimal quantization, retained multipart source geometry, and removal only of degenerate or sub-1 km2 outer-ring slivers.
