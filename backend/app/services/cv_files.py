"""Archivos que deben sobrevivir a un reinicio del servidor.

El disco del plan gratuito se borra cada vez que el servidor duerme, se
reinicia o se actualiza. Los PDF se guardan tambien en Firestore,
comprimidos y en partes (un documento admite hasta 1 MiB). Con SQLite el
disco es el del propio equipo y no hace falta copiar nada.
"""
from __future__ import annotations

from datetime import datetime
import io
import json
import logging
from pathlib import Path
import uuid
import zipfile

from app.database import catalog_cache
from app.database.firestore_client import is_firestore

logger = logging.getLogger(__name__)

PART_BYTES = 900_000
ADAPTED_FILES = ("cv.pdf", "cv.html", "adapt.json")


def _pack(directory: Path, names) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as bundle:
        for name in names:
            if (directory / name).exists():
                bundle.write(directory / name, name)
    return out.getvalue()


def _unpack(blob: bytes, directory: Path, names) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(blob)) as bundle:
        for name in names:
            if name in bundle.namelist():
                tmp = directory / f"{name}.{uuid.uuid4().hex[:8]}.tmp"
                tmp.write_bytes(bundle.read(name))
                tmp.replace(directory / name)


def _delete_parts(ref, keep: str | None = None) -> None:
    for part in ref.collection("parts").list_documents():
        if keep is None or not part.id.startswith(f"{keep}-"):
            part.delete()


def _save(ref, blob: bytes, info: str = "") -> dict:
    """Las partes van primero: el documento principal nunca apunta a un
    archivo a medio guardar."""
    version = uuid.uuid4().hex[:12]
    count = 0
    for start in range(0, len(blob), PART_BYTES):
        ref.collection("parts").document(f"{version}-{count}").set(
            {"data": blob[start:start + PART_BYTES]})
        count += 1
    data = {"version": version, "parts": count, "size": len(blob),
            "info": info, "updated_at": datetime.utcnow()}
    ref.set(data)
    _delete_parts(ref, keep=version)
    return data


def _load(ref) -> bytes | None:
    snap = ref.get()
    if not snap.exists:
        return None
    data = snap.to_dict() or {}
    blob = b""
    for index in range(int(data.get("parts") or 0)):
        part = ref.collection("parts").document(
            f"{data['version']}-{index}").get()
        if not part.exists:
            return None
        blob += (part.to_dict() or {}).get("data") or b""
    return blob if len(blob) == data.get("size") else None


# ------------------------------------------------ hojas de vida adaptadas

def _adapted_col(db, uid, email):
    """None si no se guarda: SQLite, o la demostracion (datos ficticios)."""
    from app.adapt.service import _owner_key

    if not is_firestore(db) or _owner_key(uid, email) == "guest":
        return None
    return (db.collection("users").document(str(uid))
            .collection("adapted_cvs"))


def keep_adapted(db, job_id, uid, email, status: dict) -> None:
    """Guarda el PDF recien creado y su informe. Si falla, el PDF sigue
    en el disco y la persona lo puede descargar igual."""
    from app.adapt.service import adapt_dir

    col = _adapted_col(db, uid, email)
    if col is None:
        return
    try:
        data = _save(
            col.document(str(job_id)),
            _pack(adapt_dir(job_id, uid, email), ADAPTED_FILES),
            json.dumps(status, ensure_ascii=False))
        catalog_cache.adapted(db, uid).put(str(job_id), data)
    except Exception as error:  # noqa: BLE001
        logger.warning("No se guardo el PDF de la oferta %s: %s",
                       job_id, str(error)[:200])


def adapted_status(db, job_id, uid, email) -> dict | None:
    """Estado del PDF guardado, cuando el disco ya no lo tiene."""
    col = _adapted_col(db, uid, email)
    if col is None:
        return None
    data = catalog_cache.adapted(db, uid).docs(col).get(str(job_id))
    return json.loads(data["info"]) if data and data.get("info") else None


def restore_adapted(db, job_id, uid, email) -> bool:
    """Devuelve al disco el PDF guardado. False si no hay."""
    from app.adapt.service import adapt_dir

    col = _adapted_col(db, uid, email)
    blob = _load(col.document(str(job_id))) if col is not None else None
    if not blob:
        return False
    _unpack(blob, adapt_dir(job_id, uid, email), ADAPTED_FILES)
    return True


def drop_adapted(db, job_id, uid, email) -> None:
    col = _adapted_col(db, uid, email)
    if col is None:
        return
    ref = col.document(str(job_id))
    ref.delete()
    _delete_parts(ref)
    catalog_cache.adapted(db, uid).drop(str(job_id))


# --------------------------------------- PDF de referencia de una busqueda

REFERENCE_FILES = ("cv.pdf", "cv.txt")


def _reference_doc(db, profile_id):
    return (db.collection("profile_cvs").document(str(profile_id))
            .collection("files").document("cv"))


def keep_reference(db, profile_id, directory: Path) -> None:
    if is_firestore(db):
        _save(_reference_doc(db, profile_id),
              _pack(directory, REFERENCE_FILES))


def restore_reference(db, profile_id, directory: Path) -> None:
    if not is_firestore(db) or (directory / "cv.pdf").exists():
        return
    blob = _load(_reference_doc(db, profile_id))
    if blob:
        _unpack(blob, directory, REFERENCE_FILES)


def drop_reference(db, profile_id) -> None:
    if is_firestore(db):
        ref = _reference_doc(db, profile_id)
        ref.delete()
        _delete_parts(ref)
