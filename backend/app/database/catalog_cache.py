"""Copia en memoria del catalogo de ofertas y de los estados por persona.

Firestore cobra una lectura por documento: releer todo el catalogo en
cada pantalla agotaba la cuota diaria. El backend es un solo proceso y
el unico que escribe, asi que se lee una vez y cada escritura actualiza
tambien la copia. Se vuelve a leer cada cierto tiempo por si alguien
cambio datos por fuera.
"""
from __future__ import annotations

import logging
import threading
import time

logger = logging.getLogger(__name__)

CATALOG_TTL = 6 * 3600
# La busqueda automatica los consulta cada pocos minutos.
STATES_TTL = 6 * 3600
# Si la relectura falla se sigue con lo que hay y se reintenta despues.
RETRY_AFTER = 5 * 60


class Mirror:
    """Documentos {id: datos} de una coleccion, cargados una sola vez."""

    def __init__(self, ttl: float):
        self._ttl = ttl
        self._lock = threading.RLock()
        self._docs: dict[str, dict] | None = None
        self._expires = 0.0

    def docs(self, collection) -> dict[str, dict]:
        with self._lock:
            now = time.monotonic()
            if self._docs is None or now >= self._expires:
                try:
                    self._docs = {snap.id: snap.to_dict() or {}
                                  for snap in collection.stream()}
                    self._expires = now + self._ttl
                except Exception as error:  # noqa: BLE001
                    if self._docs is None:
                        raise
                    logger.warning("No se pudo releer Firestore: %s",
                                   str(error)[:200])
                    self._expires = now + RETRY_AFTER
            return dict(self._docs)

    def put(self, doc_id: str, data: dict) -> None:
        with self._lock:
            if self._docs is not None:
                self._docs[str(doc_id)] = dict(data)

    def drop(self, doc_id: str) -> None:
        with self._lock:
            if self._docs is not None:
                self._docs.pop(str(doc_id), None)


_lock = threading.Lock()
_client = None
_mirrors: dict[tuple, Mirror] = {}


def _mirror(db, key: tuple, ttl: float) -> Mirror:
    global _client
    with _lock:
        if db.client is not _client:
            # Otra base de datos: nada de lo anterior sirve.
            _mirrors.clear()
            _client = db.client
        return _mirrors.setdefault(key, Mirror(ttl))


def jobs(db) -> Mirror:
    return _mirror(db, ("jobs",), CATALOG_TTL)


def telegram_sent(db, uid: str) -> Mirror:
    """Ofertas ya mostradas a una persona por Telegram."""
    return _mirror(db, ("telegram_sent", str(uid)), CATALOG_TTL)


def states(db, uid: str) -> Mirror:
    return _mirror(db, ("states", str(uid)), STATES_TTL)


def adapted(db, uid: str) -> Mirror:
    """Estado de los PDF adaptados que guardo una persona."""
    return _mirror(db, ("adapted", str(uid)), CATALOG_TTL)


def clear() -> None:
    with _lock:
        _mirrors.clear()
