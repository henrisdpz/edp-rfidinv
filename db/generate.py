"""Build the immutable baseline from the trusted design workbook."""

import json
from collections import defaultdict
from pathlib import Path

import openpyxl

w = {
    s.title: list(s.values)
    for s in openpyxl.load_workbook("docs/schema_rfid_equipamentos.xlsx")
}
sql = ["CREATE EXTENSION IF NOT EXISTS btree_gist"]
for schema in ("core", "rfid", "ops", "audit"):
    sql.append(f"CREATE SCHEMA {schema}")
enums = defaultdict(dict)
for s, t, _, _, v, label in w["ENUMS"][4:]:
    enums[f"{s}.{t}"][v] = label
for name, values in enums.items():
    sql.append(f"CREATE TYPE {name} AS ENUM ({', '.join(map(repr, values))})")
for s, t, _, base, check, *_ in w["DOMINIOS"][4:]:
    sql.append(f"CREATE DOMAIN {s}.{t} AS {base} CHECK ({check})")
tables = {}
for s, t, *_ in w["TABELAS"][4:]:
    if not t:
        continue
    defs, pk = [], []
    fields = {}
    tables[t] = dict(table=f"{s}.{t}", fields=fields)
    for a, b, i, c, d, nn, default, key, _, check, label, *_ in w["COLUNAS"][1:]:
        if b != t:
            continue
        fields[c] = dict(type=d, required=nn == "Sim" and not default, label=label)
        if key == "PK":
            pk.append(c)
        if default == "identity":
            if t in ("read_event", "reader_heartbeat"):
                d = "bigserial"
            else:
                d += " GENERATED ALWAYS AS IDENTITY"
        elif default:
            d += (" " if default.startswith("GENERATED") else " DEFAULT ") + default
        if nn == "Sim":
            d += " NOT NULL"
        if check:
            d += f" CHECK ({check})"
        defs.append(f"{c} {d}")
    tables[t]["pk"] = pk[0]
    defs.append("PRIMARY KEY (" + ", ".join(pk) + ")")
    suffix = f" PARTITION BY RANGE ({pk[1]})" if len(pk) > 1 else ""
    sql.append(f"CREATE TABLE {s}.{t} (\n    " + ",\n    ".join(defs) + "\n)" + suffix)
for s, t, c, a, b, k, _, action, _ in w["FKS"][1:]:
    tables[t]["fields"][c]["ref"] = b
    sql.append(
        f"ALTER TABLE {s}.{t} ADD FOREIGN KEY ({c}) REFERENCES {a}.{b} ({k}) ON DELETE {action}"
    )
for s, t, name, kind, expr, *_ in w["INDICES_CHECKS"][1:]:
    if "INDEX" in kind:
        unique = "UNIQUE " if kind.startswith("UNIQUE") else ""
        sql.append(f"CREATE {unique}INDEX {name} ON {s}.{t} {expr}")
    else:
        sql.append(f"ALTER TABLE {s}.{t} ADD CONSTRAINT {name} {kind} {expr}")
Path("db/migrations/001_schema.sql").write_text(
    ";\n".join(sql) + ";\n", encoding="utf8"
)
Path("db/schema.json").write_text(
    json.dumps(dict(tables=tables, enums=enums), ensure_ascii=False, indent=2),
    encoding="utf8",
)
