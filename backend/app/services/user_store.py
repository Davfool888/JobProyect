"""Documentos JSON por usuario, iguales en SQLite y Firestore.

SQLite: tabla `user_docs` (uid, kind, doc_id, data). Firestore:
`users/{uid}/{kind}/{doc_id}`. Lo usan las postulaciones y las
respuestas guardadas: datos propios de cada persona que nunca se
mezclan con el catalogo global de ofertas.
"""
from __future__ import annotations

from datetime import datetime
import json

from app.database.firestore_client import is_firestore

# Dueño de los datos cuando no hay sesion (pruebas y tareas internas).
LOCAL_UID = "__local__"

KINDS = ("applications", "answers", "telegram")


def _key(uid: str | None) -> str:
    return str(uid or LOCAL_UID)


def _check(kind: str) -> None:
    if kind not in KINDS:
        raise ValueError(f"Tipo de documento desconocido: {kind}")


def _col(db, uid, kind):
    # Firestore reserva los identificadores del tipo "__algo__".
    return (db.collection("users").document(_key(uid).strip("_"))
            .collection(kind))


def _doc(db, uid, kind, doc_id):
    return _col(db, uid, kind).document(str(doc_id))


def get(db, uid: str | None, kind: str, doc_id) -> dict | None:
    _check(kind)
    if is_firestore(db):
        snap = _doc(db, uid, kind, doc_id).get()
        return json.loads((snap.to_dict() or {}).get("data") or "{}") \
            if snap.exists else None
    from app.database.models import UserDoc

    row = db.get(UserDoc, (_key(uid), kind, str(doc_id)))
    return json.loads(row.data or "{}") if row else None


def put(db, uid: str | None, kind: str, doc_id, data: dict) -> dict:
    _check(kind)
    text = json.dumps(data, ensure_ascii=False)
    now = datetime.utcnow()
    if is_firestore(db):
        _doc(db, uid, kind, doc_id).set({"data": text, "updated_at": now})
        return data
    from app.database.models import UserDoc

    key = (_key(uid), kind, str(doc_id))
    row = db.get(UserDoc, key)
    if row is None:
        row = UserDoc(uid=key[0], kind=key[1], doc_id=key[2])
        db.add(row)
    row.data = text
    row.updated_at = now
    db.commit()
    return data


def delete(db, uid: str | None, kind: str, doc_id) -> bool:
    _check(kind)
    if is_firestore(db):
        ref = _doc(db, uid, kind, doc_id)
        if not ref.get().exists:
            return False
        ref.delete()
        return True
    from app.database.models import UserDoc

    row = db.get(UserDoc, (_key(uid), kind, str(doc_id)))
    if row is None:
        return False
    db.delete(row)
    db.commit()
    return True


def list_all(db, uid: str | None, kind: str) -> dict[str, dict]:
    """{doc_id: data} de ese usuario."""
    _check(kind)
    if is_firestore(db):
        return {snap.id: json.loads((snap.to_dict() or {}).get("data") or "{}")
                for snap in _col(db, uid, kind).stream()}
    from app.database.models import UserDoc

    rows = db.query(UserDoc).filter(
        UserDoc.uid == _key(uid), UserDoc.kind == kind).all()
    return {row.doc_id: json.loads(row.data or "{}") for row in rows}
