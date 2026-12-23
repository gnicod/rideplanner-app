# RidePlanner API

See the [connected development setup](../README.md) for a fresh local installation. The local Compose stack includes isolated PostGIS, Redis and routing services. Run npm ci, npm run build and npm test -- --runInBand here to check the API without starting those services.

The API serves /v1. The web proxy adds /api. Keep the database and Redis private. Supply real credentials only through your deployment environment. Use the local schema synchronization flag only for disposable databases.
