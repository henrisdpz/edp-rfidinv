import csv
import io

from fastapi import APIRouter, Depends, HTTPException, Response

from ..controls import scoped_query
from ..dependencies import account, connection
from ..report_queries import REPORTS

router = APIRouter()


@router.get("/reports/{name}")
def report(
    name: str, download: bool = False, u=Depends(account), db=Depends(connection, scope="function")
):
    denied = u.get("denied",{})
    if download and "export" in denied.get("reports",[]):
        raise HTTPException(403, "Exportação bloqueada.")
    related = {"compliance":["scan_session","vehicle","location"],"divergences":["scan_session","equipment"],
               "due":["equipment"],"unseen":["equipment","scan_session"],"kits":["equipment","vehicle"],"schedule":["location"]}
    if any("view" in denied.get(k,[]) for k in related.get(name,[])):
        raise HTTPException(403, "Consulta bloqueada.")
    if name not in REPORTS:
        raise HTTPException(404, "Relatório indisponível.")
    sql = REPORTS[name]
    cur = db.execute(scoped_query(sql,u))
    if not download:
        return cur.fetchall()
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";")
    writer.writerow([c.name for c in cur.description])
    for row in cur:
        writer.writerow(
            [
                "'" + v
                if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@"))
                else v
                for v in row.values()
            ]
        )
    return Response(
        "\ufeff" + buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{name}.csv"'},
    )
