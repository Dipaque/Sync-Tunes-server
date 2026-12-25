# Changelog

All notable changes to this project will be documented in this file.

## [1.4.2] - 2026-12-25
### Fixed
- Removed cache for post api in playlists
- Extracted user_id from the headers

## [1.4.1] - 2026-12-25
### Improvements
- Added redis route cache to playlist route
- Added auth cache to user activity route 

## [1.4.0] - 2026-12-21
### Improvements
- Added edit feature and remove single song feature in custom playlists

## [1.3.0] - 2026-12-20
### Added
- Added api's to store and get playlist
- Added cloud bucket to store playlist thumbnail images

## [1.2.1] - 2026-12-20
### Changes
- Moved worker process to main thread with lower concurrency and gracefull shutdown

## [1.2.0] - 2026-12-20
### Added
- Added new api get fetch artist's albums and songs
- Added DB integration using supabase
- Add BullMQ worker to run background job to store artist songs in DB

### Improvements
- Changed yt-music into a singleton instance and single initialization

## [1.1.1] - 2026-12-16
### Changes
- Migrated from es6 to node.js 

## [1.1.0] - 2026-08-10
### Added
- **Unified Library Endpoint (`/api/library/all`)**: Added a new endpoint to serve a user's liked songs, artists, albums, and playlists in a single optimized payload.
- **Dynamic Like Controller (`/api/library/like-entity`)**: Implemented an entity-agnostic endpoint that accepts an ID and Type, automatically queries `ytmusic-api` for the required metadata, and stores it in the correct Firestore array.
- **User Rooms Endpoint (`/api/library/my-rooms`)**: Added a query endpoint to fetch all rooms where the requesting user is the assigned admin.

### Changed
- **Language-Aware Home API (`/api/music/home`)**: Completely overhauled the `getHome` controller. It now runs parallel tailored searches (Songs, Albums, Playlists) based on a `lang` query param and maps the raw data strictly to a frontend-compatible Zod schema.

### Fixed
- **Firestore Undefined Crash**: Fixed a critical bug in `likeEntity` where missing fields from the YouTube Music API (like `.title` vs `.name`) resulted in `undefined` values, crashing Firestore `updateDoc` calls. Added strict fallbacks (`|| "Unknown"`).
- **Redis Middleware Error**: Resolved `TypeError: redisClient.get is not a function` by properly exposing the actual Redis client instance from within the custom wrapper class.
- **ESM Routing Fix**: Fixed Node.js initialization crash by switching CommonJS exports to ES Module `export default router;` inside the router configuration.