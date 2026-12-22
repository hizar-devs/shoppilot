"""Regenerates docs/DATABASE.md from the SQLAlchemy models: python scripts_gen_schema_doc.py"""
from app import create_app
from app.extensions import db

app = create_app("testing")
lines = ["# Database schema", "", "Generated from the models by `backend/scripts_gen_schema_doc.py`. PostgreSQL in production.", "",
         "Every table that holds business data has a NOT NULL, indexed `business_id`. Child tables reference parents through",
         "composite foreign keys `(business_id, id)`, so the database refuses cross-business references.", ""]
with app.app_context():
    for name, t in sorted(db.metadata.tables.items()):
        lines += [f"## `{name}`", "", "| Column | Type | Null | Notes |", "|---|---|---|---|"]
        fks = {c.name: [f"{fk.column.table.name}.{fk.column.name}" for fk in c.foreign_keys] for c in t.columns}
        for c in t.columns:
            notes = []
            if c.primary_key: notes.append("PK")
            if c.unique: notes.append("unique")
            if c.index: notes.append("indexed")
            if fks[c.name]: notes.append("FK " + ", ".join(fks[c.name]))
            lines.append(f"| {c.name} | {c.type} | {'yes' if c.nullable else 'no'} | {'; '.join(notes)} |")
        extra = []
        for con in sorted(t.constraints, key=lambda c: str(c.name)):
            kind = type(con).__name__
            if kind == "ForeignKeyConstraint" and len(con.columns) > 1:
                extra.append(f"composite FK `{', '.join(c.name for c in con.columns)}` -> `{con.elements[0].column.table.name}`(business_id, id)")
            elif kind == "UniqueConstraint":
                extra.append(f"unique `{', '.join(c.name for c in con.columns)}`")
            elif kind == "CheckConstraint":
                extra.append(f"check `{con.sqltext}`")
        if extra:
            lines += ["", "Constraints:", ""] + [f"- {e}" for e in extra]
        lines.append("")
open("../docs/DATABASE.md", "w", encoding="utf-8").write("\n".join(lines))
print("written", len(lines), "lines")
