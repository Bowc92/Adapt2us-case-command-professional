"""Local matter and access-control prototype, not an authenticated service."""
import sqlite3
from contextlib import closing

class Matters:
    def __init__(self,path):
        self.path=path
        with closing(sqlite3.connect(path)) as db,db:
            db.executescript("CREATE TABLE IF NOT EXISTS matters(tenant TEXT,id TEXT,title TEXT,PRIMARY KEY(tenant,id)); CREATE TABLE IF NOT EXISTS grants(tenant TEXT,matter TEXT,principal TEXT,role TEXT,PRIMARY KEY(tenant,matter,principal)); CREATE TABLE IF NOT EXISTS time_entries(tenant TEXT,matter TEXT,id TEXT,principal TEXT,minutes INTEGER,note TEXT,PRIMARY KEY(tenant,matter,id));")
    def create(self,tenant,id,title,owner):
        if not all(isinstance(x,str) and 0<len(x)<=256 for x in (tenant,id,title,owner)):
            raise ValueError("Invalid matter")
        with closing(sqlite3.connect(self.path)) as db,db:
            db.execute("INSERT INTO matters VALUES(?,?,?)",(tenant,id,title))
            db.execute("INSERT INTO grants VALUES(?,?,?,?)",(tenant,id,owner,"admin"))
    def role(self,db,tenant,matter,principal):
        r=db.execute("SELECT role FROM grants WHERE tenant=? AND matter=? AND principal=?",(tenant,matter,principal)).fetchone()
        return r[0] if r else None
    def grant(self,tenant,matter,actor,principal,role):
        if role not in ("attorney","staff","viewer") or not principal:
            raise ValueError("Invalid role")
        with closing(sqlite3.connect(self.path)) as db,db:
            if self.role(db,tenant,matter,actor)!="admin":
                raise PermissionError("Matter admin required")
            if self.role(db,tenant,matter,principal)=="admin":
                raise PermissionError("Cannot replace owner")
            db.execute("INSERT INTO grants VALUES(?,?,?,?) ON CONFLICT(tenant,matter,principal) DO UPDATE SET role=excluded.role",(tenant,matter,principal,role))
    def log_time(self,tenant,matter,principal,id,minutes,note):
        if type(minutes) is not int or not 1<=minutes<=1440 or not note:
            raise ValueError("Invalid time entry")
        with closing(sqlite3.connect(self.path)) as db,db:
            if self.role(db,tenant,matter,principal) not in ("admin","attorney","staff"):
                raise PermissionError("Matter write permission required")
            db.execute("INSERT INTO time_entries VALUES(?,?,?,?,?,?)",(tenant,matter,id,principal,minutes,note))
    def entries(self,tenant,matter,principal):
        with closing(sqlite3.connect(self.path)) as db:
            if self.role(db,tenant,matter,principal) is None:
                raise PermissionError("Matter membership required")
            return db.execute("SELECT id,principal,minutes,note FROM time_entries WHERE tenant=? AND matter=? ORDER BY id",(tenant,matter)).fetchall()
