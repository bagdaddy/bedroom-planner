# app/

Capacitor shell around the built `web/` bundle, iOS first. Native code only for LiDAR scanning (one Swift plugin wrapping Apple's RoomPlan).

Status: scaffold only. The iOS project (`app/ios/`) is not generated yet because this machine has no full Xcode; tasks I1-1 to I1-3 are deferred. Everything must keep working in the web app, which accepts a scan as an uploaded JSON file.

- `pnpm --filter @designi/app dev` runs the web app (the shell has nothing of its own to serve).
- `pnpm --filter @designi/app ios` builds web, syncs and opens Xcode (needs Xcode and `npx cap add ios` once).
- `pnpm --filter @designi/app test` checks the Capacitor config.
