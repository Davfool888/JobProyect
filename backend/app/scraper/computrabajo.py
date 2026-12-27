"""Scraper de Computrabajo (co.computrabajo.com).

URLs verificadas (dic-2026):
  nacional: /trabajo-de-{slug}
  ciudad:   /trabajo-de-{slug}-en-{ciudad}   (Bogota es "bogota-dc")
  pagina 2: ?p=2

El listado de la ciudad ya sale con lo mas nuevo primero (tras unas
pocas destacadas). No se usa ?by=publicationtime: medido en vivo, trae
menos ofertas del dia que el orden normal.
"""
from __future__ import annotations

import logging
import time
from collections.abc import Callable

from app.config import COMPUTRABAJO_BASE_URL
from app.config import USER_AGENT
from app.scraper.base import BaseScraper
from app.scraper.base import filter_by_location
from app.scraper.base import slugify_query
from app.scraper.parser import parse_job_cards
from app.scraper.parser import parse_job_detail
from app.scraper.parser import parse_total_offers

logger = logging.getLogger(__name__)

# Re-export para compatibilidad con codigo que lo importaba de aqui.
__all__ = ["ComputrabajoScraper", "slugify_query"]


class ComputrabajoScraper(BaseScraper):
    source = "computrabajo"

    def __init__(self, delay: float = 1.0, max_retries: int = 3):
        super().__init__(COMPUTRABAJO_BASE_URL, USER_AGENT, delay, max_retries)

    def _build_search_url(
        self, query: str, page: int = 1, city: str = ""
    ) -> str:
        slug = slugify_query(query)
        if not slug:
            raise ValueError("La consulta de busqueda esta vacia.")
        url = f"{self.base_url}/trabajo-de-{slug}"
        if city:
            url = f"{url}-en-{city}"
        if page > 1:
            url = f"{url}?p={page}"
        return url

    @staticmethod
    def _city_slug(location: str | None) -> str:
        """'Bogotá, D.C.' -> 'bogota-dc'; 'Cali, Valle' -> 'cali'."""
        slug = slugify_query((location or "").split(",")[0])
        return "bogota-dc" if slug.startswith("bogota") else slug

    def _first_page(self, query: str, city: str) -> tuple[str, str]:
        """Devuelve (html, ciudad_usada) de la pagina 1. Si el listado de
        la ciudad falla o sale vacio, cae al nacional (ciudad '')."""
        if city:
            url = self._build_search_url(query, 1, city)
            logger.info("Consultando %s", url)
            try:
                html = self._get(url)
                if parse_job_cards(html, self.base_url):
                    return html, city
            except RuntimeError as error:
                logger.warning("Listado de '%s' no disponible: %s", city, error)
            time.sleep(self.delay)
        url = self._build_search_url(query)
        logger.info("Consultando %s", url)
        return self._get(url), ""

    def search(
        self,
        query: str,
        max_pages: int = 1,
        include_details: bool = False,
        location: str | None = None,
        on_page: Callable[[list[dict], int], None] | None = None,
    ) -> list[dict]:
        """Busca ofertas. Pagina con ?p=2, ?p=3... hasta max_pages."""
        max_pages = max(1, min(max_pages, 10))
        all_jobs: list[dict] = []
        seen: set[str] = set()

        html, city = self._first_page(query, self._city_slug(location))

        for page in range(1, max_pages + 1):
            if page > 1:
                url = self._build_search_url(query, page, city)
                logger.info("Consultando %s", url)
                html = self._get(url)
            jobs = parse_job_cards(html, self.base_url)

            if page == 1:
                total = parse_total_offers(html)
                if total is not None:
                    logger.info("Total ofertas reportado: %s", total)

            if not jobs:
                break

            fresh = [j for j in jobs if j["url"] not in seen]
            for job in fresh:
                seen.add(job["url"])
            all_jobs.extend(fresh)
            if on_page is not None:
                on_page(list(fresh), page)

            # Si una pagina trae menos de ~15 resultados, no hay mas paginas.
            if len(jobs) < 5:
                break
            if page < max_pages:
                time.sleep(self.delay)

        if include_details:
            for job in all_jobs:
                try:
                    detail = self.get_job_detail(job["url"])
                    job["description"] = detail.get("description", "")
                    job["tags"] = detail.get("tags", [])
                    job["requirements"] = detail.get("requirements", [])
                    time.sleep(self.delay)
                except Exception as error:  # noqa: BLE001
                    logger.warning(
                        "No se pudo obtener detalle de %s: %s",
                        job["url"],
                        error,
                    )

        # El listado puede ser nacional o traer ofertas de otra ciudad:
        # el filtro final va siempre.
        return filter_by_location(all_jobs, location)

    def get_job_detail(self, url: str) -> dict:
        html = self._get(url)
        return parse_job_detail(html)
