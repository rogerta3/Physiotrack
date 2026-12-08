#!/usr/bin/env python3
"""
Imitación de la API de Supabase contra el Postgres local.

Cubre lo que usa PhysioTrack:
  · /rest/v1/rpc/<funcion>  — las funciones del paciente (rol anon)
  · /auth/v1/signup, /auth/v1/token  — alta y acceso del fisio
  · /rest/v1/<tabla>  — lectura y escritura del fisio (rol authenticated)

Lo importante es que respeta los roles: cada petición fija `anon` o
`authenticated` y, en el segundo caso, el identificador del usuario. Así las
políticas de seguridad por fila se comportan igual que en Supabase, que es lo
que queremos comprobar.

NO forma parte de PhysioTrack: vive en la carpeta de verificación.
"""
import json
import os
import pathlib
import re
import secrets
import sys
import threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote

import psycopg2

DSN = "host=/tmp/pgsock port=5433 user=postgres dbname=pt_app"
RAIZ = os.environ.get("PROYECTO") or str(pathlib.Path(__file__).resolve().parent.parent)

RPC_PACIENTE = {
    "paciente_entrar":         ["p_codigo"],
    "paciente_programa":       ["p_codigo"],
    "paciente_guardar_sesion": ["p_codigo", "p_sesion"],
    "paciente_historial":      ["p_codigo"],
    "paciente_notas":          ["p_codigo"],
    "paciente_marcar_nota":    ["p_codigo", "p_nota"],
}

# Funciones que también puede llamar el fisio autenticado.
RPC_FISIO = {"generar_codigo": []}

TABLAS = {"fisios", "pacientes", "ejercicios", "programas",
          "fases", "fase_ejercicios", "sesiones", "sesion_ejercicios", "notas"}

sesiones = {}          # token -> user_id
local = threading.local()


def cx():
    if not hasattr(local, "c") or local.c.closed:
        local.c = psycopg2.connect(DSN)
        local.c.autocommit = False
    return local.c


def como(cur, rol, uid=None):
    """Fija el rol y el usuario de la petición, como hace Supabase con el JWT."""
    cur.execute("set local role %s" % rol)
    if uid:
        cur.execute("select set_config('request.jwt.claim.sub', %s, true)", (uid,))


# --------------------------------------------------------------------------
# Traductor del subconjunto de PostgREST que usa la aplicación
# --------------------------------------------------------------------------

def traducir_select(tabla, select):
    """
    'select=*,sesiones(id,fecha)' -> columnas con la relación embebida como
    un array JSON, que es lo que devuelve PostgREST.
    """
    if not select or select == "*":
        return "*"

    partes, nivel, actual = [], 0, ""
    for ch in select:
        if ch == "," and nivel == 0:
            partes.append(actual); actual = ""
            continue
        if ch == "(":
            nivel += 1
        elif ch == ")":
            nivel -= 1
        actual += ch
    if actual:
        partes.append(actual)

    cols = []
    for p in partes:
        p = p.strip()
        m = re.match(r"^(\w+)\((.*)\)$", p, re.S)
        if m:
            rel, sub = m.group(1), m.group(2)
            cols.append(embebido(tabla, rel, sub))
        else:
            cols.append("t." + p if p != "*" else "t.*")
    return ", ".join(cols)


# Cómo se enlaza cada relación con su tabla padre.
ENLACES = {
    ("pacientes", "sesiones"):          ("paciente_id", "id"),
    ("programas", "fases"):             ("programa_id", "id"),
    ("fases", "fase_ejercicios"):       ("fase_id", "id"),
    ("fase_ejercicios", "ejercicios"):  ("id", "ejercicio_id"),   # al revés
    ("sesiones", "sesion_ejercicios"):  ("sesion_id", "id"),
}


def embebido(padre, rel, sub, prefijo="t"):
    enlace = ENLACES.get((padre, rel))
    if not enlace:
        return "null as " + rel

    hijo_col, padre_col = enlace
    sub = sub.strip()

    # Sub-relaciones anidadas dentro del embebido.
    campos, nivel, actual = [], 0, ""
    for ch in sub:
        if ch == "," and nivel == 0:
            campos.append(actual); actual = ""
            continue
        if ch == "(":
            nivel += 1
        elif ch == ")":
            nivel -= 1
        actual += ch
    if actual:
        campos.append(actual)

    cols = []
    for c in campos:
        c = c.strip()
        m = re.match(r"^(\w+)\((.*)\)$", c, re.S)
        if m:
            cols.append(embebido(rel, m.group(1), m.group(2), prefijo=rel))
        elif c == "*":
            cols.append(f"{rel}.*")
        else:
            cols.append(f"{rel}.{c}")

    interior = ", ".join(cols)

    # ejercicios cuelga al revés: el padre guarda la clave.
    if (padre, rel) == ("fase_ejercicios", "ejercicios"):
        return (f"(select to_jsonb(x) from (select {interior} from public.{rel} {rel} "
                f"where {rel}.id = {prefijo}.ejercicio_id) x) as {rel}")

    return (f"coalesce((select jsonb_agg(to_jsonb(x)) from "
            f"(select {interior} from public.{rel} {rel} "
            f"where {rel}.{hijo_col} = {prefijo}.{padre_col}) x), '[]'::jsonb) as {rel}")


OPS = {"eq": "=", "neq": "<>", "gt": ">", "gte": ">=", "lt": "<", "lte": "<=",
       "like": "like", "ilike": "ilike", "is": "is"}


def traducir_filtros(q):
    where, valores = [], []
    for clave, lista in q.items():
        if clave in ("select", "order", "limit", "offset"):
            continue
        for v in lista:
            m = re.match(r"^(\w+)\.(.*)$", v, re.S)
            if not m:
                continue
            op, valor = m.group(1), m.group(2)
            if op not in OPS:
                continue
            if op == "is":
                where.append(f"t.{clave} is {'null' if valor == 'null' else valor}")
            else:
                where.append(f"t.{clave} {OPS[op]} %s")
                valores.append(valor)
    return where, valores


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=RAIZ, **kw)

    def log_message(self, *a):
        pass

    # ---------------- utilidades ----------------

    def _json(self, codigo, cuerpo):
        datos = json.dumps(cuerpo, default=str).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(datos)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Expose-Headers", "*")
        self.end_headers()
        self.wfile.write(datos)

    def _cuerpo(self):
        largo = int(self.headers.get("Content-Length") or 0)
        if not largo:
            return None
        try:
            return json.loads(self.rfile.read(largo))
        except json.JSONDecodeError:
            return None

    def _uid(self):
        cab = self.headers.get("Authorization") or ""
        tok = cab.replace("Bearer ", "").strip()
        return sesiones.get(tok)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods",
                         "GET, POST, PATCH, DELETE, OPTIONS")
        self.end_headers()

    # ---------------- enrutado ----------------

    def do_GET(self):
        ruta = urlparse(self.path).path
        if ruta.startswith("/rest/v1/"):
            return self.tabla("GET")
        return super().do_GET()

    def do_POST(self):
        ruta = urlparse(self.path).path
        if ruta.startswith("/auth/v1/"):
            return self.auth()
        if ruta.startswith("/rest/v1/rpc/"):
            return self.rpc()
        if ruta.startswith("/rest/v1/"):
            return self.tabla("POST")
        return self._json(404, {"message": "No encontrado"})

    def do_PATCH(self):
        return self.tabla("PATCH")

    def do_DELETE(self):
        return self.tabla("DELETE")

    # ---------------- autenticación ----------------

    def auth(self):
        ruta = urlparse(self.path).path
        cuerpo = self._cuerpo() or {}
        correo = (cuerpo.get("email") or "").strip().lower()
        clave = cuerpo.get("password") or ""

        if ruta.endswith("/logout"):
            tok = (self.headers.get("Authorization") or "").replace("Bearer ", "").strip()
            sesiones.pop(tok, None)
            return self._json(204, {})

        c = cx()
        try:
            with c.cursor() as cur:
                if ruta.endswith("/signup"):
                    if len(clave) < 6:
                        c.rollback()
                        return self._json(400, {"msg": "Password too short"})
                    cur.execute("select id from auth.users where email = %s", (correo,))
                    if cur.fetchone():
                        c.rollback()
                        return self._json(400, {"msg": "User already registered"})
                    meta = json.dumps(cuerpo.get("data") or {})
                    cur.execute(
                        "insert into auth.users (email, raw_user_meta_data) "
                        "values (%s, %s::jsonb) returning id", (correo, meta))
                    uid = str(cur.fetchone()[0])
                    c.commit()
                else:  # token
                    cur.execute("select id from auth.users where email = %s", (correo,))
                    fila = cur.fetchone()
                    c.rollback()
                    if not fila:
                        return self._json(400, {"error_description": "Invalid login credentials"})
                    uid = str(fila[0])
        except psycopg2.Error as e:
            c.rollback()
            return self._json(500, {"msg": str(e)})

        tok = secrets.token_urlsafe(24)
        sesiones[tok] = uid
        return self._json(200, {
            "access_token": tok,
            "refresh_token": tok,
            "expires_in": 3600,
            "token_type": "bearer",
            "user": {"id": uid, "email": correo},
        })

    # ---------------- funciones ----------------

    def rpc(self):
        fn = urlparse(self.path).path.rsplit("/", 1)[-1]
        if not self.headers.get("apikey"):
            return self._json(401, {"message": "No apikey"})

        uid = self._uid()
        if fn in RPC_PACIENTE:
            firma, rol = RPC_PACIENTE[fn], "anon"
        elif fn in RPC_FISIO and uid:
            firma, rol = RPC_FISIO[fn], "authenticated"
        else:
            return self._json(404, {"message": f"Función no expuesta: {fn}"})

        params = self._cuerpo() or {}
        args, valores = [], []
        for nombre in firma:
            if nombre in params:
                v = params[nombre]
                args.append(f"{nombre} => %s")
                valores.append(json.dumps(v) if isinstance(v, (dict, list)) else v)

        c = cx()
        try:
            with c.cursor() as cur:
                como(cur, rol, uid if rol == "authenticated" else None)
                cur.execute(f"select public.{fn}({', '.join(args)}) as r", valores)
                fila = cur.fetchone()
                c.commit()
                return self._json(200, fila[0] if fila else None)
        except psycopg2.Error as e:
            c.rollback()
            codigo = (e.pgcode or "").strip()
            msg = (e.diag.message_primary if e.diag else str(e)) or str(e)
            return self._json(400 if codigo == "P0002" else 500,
                              {"code": codigo, "message": msg})

    # ---------------- tablas ----------------

    def tabla(self, metodo):
        u = urlparse(self.path)
        tabla = u.path.replace("/rest/v1/", "").split("?")[0]
        if tabla not in TABLAS:
            return self._json(404, {"message": f"Tabla desconocida: {tabla}"})

        if not self.headers.get("apikey"):
            return self._json(401, {"message": "No apikey"})

        uid = self._uid()
        if not uid:
            return self._json(401, {"message": "JWT inválido o ausente"})

        q = {k: v for k, v in parse_qs(u.query, keep_blank_values=True).items()}
        select = unquote(q.get("select", ["*"])[0])
        where, valores = traducir_filtros(q)
        cuerpo = self._cuerpo()
        devolver = "return=representation" in (self.headers.get("Prefer") or "")

        c = cx()
        try:
            with c.cursor() as cur:
                como(cur, "authenticated", uid)

                if metodo == "GET":
                    sql = f"select {traducir_select(tabla, select)} from public.{tabla} t"
                    if where:
                        sql += " where " + " and ".join(where)
                    if "order" in q:
                        campo, _, dir_ = unquote(q["order"][0]).partition(".")
                        sql += f" order by t.{campo} {'desc' if dir_ == 'desc' else 'asc'}"
                    if "limit" in q:
                        sql += f" limit {int(q['limit'][0])}"
                    cur.execute(sql, valores)
                    cols = [d[0] for d in cur.description]
                    filas = [dict(zip(cols, f)) for f in cur.fetchall()]
                    c.commit()
                    return self._json(200, filas)

                if metodo == "POST":
                    items = cuerpo if isinstance(cuerpo, list) else [cuerpo]
                    salida = []
                    for it in items:
                        campos = list(it.keys())
                        marcas = ", ".join(["%s"] * len(campos))
                        vals = [json.dumps(it[k]) if isinstance(it[k], (dict, list))
                                else it[k] for k in campos]
                        sql = (f"insert into public.{tabla} ({', '.join(campos)}) "
                               f"values ({marcas}) returning *")
                        cur.execute(sql, vals)
                        cols = [d[0] for d in cur.description]
                        salida.append(dict(zip(cols, cur.fetchone())))
                    c.commit()
                    return self._json(201, salida if devolver else [])

                if metodo == "PATCH":
                    campos = list((cuerpo or {}).keys())
                    if not campos:
                        c.rollback()
                        return self._json(400, {"message": "Nada que cambiar"})
                    sets = ", ".join(f"{k} = %s" for k in campos)
                    vals = [json.dumps(cuerpo[k]) if isinstance(cuerpo[k], (dict, list))
                            else cuerpo[k] for k in campos]
                    sql = f"update public.{tabla} t set {sets}"
                    if where:
                        sql += " where " + " and ".join(where)
                    sql += " returning *"
                    cur.execute(sql, vals + valores)
                    cols = [d[0] for d in cur.description]
                    filas = [dict(zip(cols, f)) for f in cur.fetchall()]
                    c.commit()
                    return self._json(200, filas if devolver else [])

                if metodo == "DELETE":
                    sql = f"delete from public.{tabla} t"
                    if where:
                        sql += " where " + " and ".join(where)
                    cur.execute(sql, valores)
                    c.commit()
                    return self._json(204, [])

        except psycopg2.Error as e:
            c.rollback()
            msg = (e.diag.message_primary if e.diag else str(e)) or str(e)
            return self._json(400, {"code": (e.pgcode or "").strip(), "message": msg})


if __name__ == "__main__":
    puerto = int(sys.argv[1]) if len(sys.argv) > 1 else 8099
    print(f"Imitación de Supabase en http://127.0.0.1:{puerto}")
    ThreadingHTTPServer(("127.0.0.1", puerto), Handler).serve_forever()
