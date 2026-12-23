# Weekly OSM POI import (k8s/poi-import.yaml, runbook k8s/poi-import.README.md).
# osmium filters and exports the Geofabrik extracts, psql loads them (python3 streams the 3D world's
# roads, extras and crossings into COPY files). No Node, no build step
FROM mirror.gcr.io/library/debian:trixie-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends osmium-tool postgresql-client curl ca-certificates gawk python3 \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --uid 10001 --create-home poi

WORKDIR /app
COPY import.sh world-import.sh world-convert.py world-config.json poly-to-wkt.awk export-config.json export-roads-config.json ./
COPY sql ./sql
RUN chmod +x import.sh world-import.sh world-convert.py

USER 10001
ENV WORKDIR=/work
ENTRYPOINT ["/app/import.sh"]
