# Where scheduled sends and delivery run

Date: 2026-11-28. Asked by the owner: evaluate a new docker service that leverages the C# service and whose failure does not affect the
site, and also a new Node project.

## Facts from the code

| Fact | Evidence |
|---|---|
| The site's data is one SQLite file, `Data/db.sqlite`, in a bind-mounted folder | `DSL/Server/Server.Web.Public/Managers/AppManager.cs:80,88`, `DSL/Server/docker-compose-prod.yml` (`./Data:/app/Data`) |
| The data layer shares one connection, looks rows up by key or scans the whole table, and `QueryItems` is not implemented | `DSL/Server/Server.Datastore/SqlClient.cs` |
| No journal mode or busy timeout is set, writes are cut off after 3 seconds, and failures are logged and swallowed | `SqlClient.cs`, `Server.Core/Constants.cs:31` |
| The push sender and the two push controllers live inside the web project | `Server.Web.Public/Services/Push/FirebasePushSender.cs`, `Controllers/PushController.cs`, `AnnouncementsController.cs` |
| The app registers again at every launch while signed in | `shatteredarchive-mobile/dsl-client/features/push/push-token-registration.ts` (`initPushTokenRegistration`) |
| Node already signs service assertions; verification exists only inside the auth server | `services/services-server/src/auth-introspect-client.ts:51`, `apps/auth-server/src/crypto-primitives.ts:158` |

## Options

**A. C# worker sharing the site's database.** A new console service in `DSL` references the data project and mounts `Data/`.

**B. C# worker with its own database.** A new service in `DSL` owns its own SQLite file and serves the push endpoints itself. The sender
moves into a library both can use.

**C. Node service.** A new `apps/` service and `services/` core package in `ShatteredArchive`, with `firebase-admin`, its own database and
the push endpoints. The site keeps the announcements admin page, which forwards with a signed assertion.

| | A. C#, shared database | B. C#, own database | C. Node service |
|---|---|---|---|
| Worker down, site unaffected | Mostly. A worker holding a write lock can make site writes fail silently | Yes | Yes |
| Site down, notifications still work | No for data changes, partly for sends | Yes | Yes |
| Reuses | Sender, data layer, Firebase key | Sender, data layer, Firebase key | Service helpers, assertion signing, test and deploy tooling |
| Must be built | Worker host, safe sharing of SQLite | Worker web host, assertion check, nginx route | Sender, assertion check as a shared package, nginx route |
| Data layer for preferences and send logs | Key lookup and full scans | Key lookup and full scans | New schema, designed for these queries |
| Same repo and language as the listener, bot and calendar services | No | No | Yes, if those are Node |
| Existing registrations | Stay | Move (the app re-registers at launch) | Move (the app re-registers at launch) |
| Earlier decision "delivery lives in the C# site" | Kept in part | Kept as C#, not as the site | Replaced |

Not tested: SQLite file locking between two containers on this Windows machine's bind mounts. It is a reason for caution about A.

## Recommendation

**C, the Node service.** A is the only option that keeps the site's data in one place, and it is also the only one that can hurt the site.
Between B and C, what C# would reuse is one sender class and a data layer that does not suit these queries, while C keeps all the new
services in one repo with one toolchain. B is the choice if keeping push code and the Firebase key in `DSL` matters more than that.

Under B or C the installed app keeps working if `/api/push/register-token` keeps its path and request shape, routed to the new service.
Registrations of signed-out or unopened installs do not move on their own; a one-time export would cover them.
