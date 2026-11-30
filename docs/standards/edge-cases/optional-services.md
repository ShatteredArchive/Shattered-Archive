---
topic: Optional third-party and hosted services in a source available project
prefix: OPTSVC
applies-when: new external dependency, third-party SDK, Firebase, analytics, push, hosted API, API key, service account, default origin or base URL, source available, self hosting, fork
---

### OPTSVC-01 A build or start fails, or calls the owner's hosted service, because an optional service is not configured
- Applies when: work adds or touches a third-party SDK, a key or config file that is not committed, or an address of a hosted service.
- Edge case: someone building from the source has none of the owner's configuration, so the build or start fails, the third-party code runs
  unconfigured and crashes, or the client quietly uses the owner's hosted service through a default address.
- Required behaviour: the build and the service work without it; the third-party code loads only when configured; no default points at the
  owner's hosted service; what is off, why, and how to set it up is said where the person will see it and written down.
- Verify: a build and a start with no configuration, showing success, the message that names what is off, and no request to the third party or
  the owner's service.
- Origin: 2026-11-28_discord-calendar-and-game-status-alerts

### OPTSVC-02 An address set by a build environment variable is stale or missing in a released build
- Applies when: a service address or feature switch is read from an environment variable at build time.
- Edge case: the build tool reuses a bundle made with the old value, or the variable is unset on the release machine, so the published app silently points at the wrong place or has features off.
- Required behaviour: a change of value rebuilds the bundle; a build meant for publication refuses when the required addresses are unset or local, and prints the ones it used.
- Verify: build twice with different values and no cleaning, and find only the second value in the bundle; a publish run with an unset value fails with the variable named.
- Origin: 2026-11-28_mobile-repo-public-readiness
