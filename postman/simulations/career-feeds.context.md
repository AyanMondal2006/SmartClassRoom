# Lever pagination and interrupted-sync check

This local simulation supplies synthetic responses for the public Lever Postings API. It exercises SmartClassroom's actual feed ingestion and MongoDB transaction. It accepts no credentials and sends no notifications to real users.

## Reproduce

From the repository root, start the Postman CLI simulation in one terminal.

```powershell
postman simulation run postman/simulations/career-feeds.sim.yaml --port 17421 --no-history
```

In another terminal, run the adapter against the local route.

```powershell
node scripts/career-feed-check.mjs
```

The check creates and stops a disposable MongoDB replica set. Stop the simulation with Ctrl+C when it finishes.

## Observed behavior

The first request to `/lever/v0/postings/example` returns two synthetic requisitions with the same title and distinct provider IDs. Both are stored with their descriptions and skills. A second refresh at `/lever/v0/postings/interrupted` receives 100 results at offset zero and HTTP 503 at offset 100. The feed state becomes unavailable, its previous successful timestamp survives, and both confirmed records remain active. The incomplete page adds no new records. The simulation tests these failure semantics independently of Lever availability or production feed volumes.
