# Collaboration protocol (version 2)

This document describes how editors talk to a shared room. It is written for people who connect rooms across networks: tunnel and virtual-LAN tools, reverse proxies, or other clients. Editor version 1.4.0 speaks protocol version 2: version 1 plus roles, assignments, access requests and a change log. A 1.4 room refuses version 1 clients (1.3 editors), because they do not know the rules and would keep sending changes the room refuses.

## Overview

- **Who holds the room.** The person who shares a project runs the room inside their editor. The room keeps the authoritative copy of the project and writes it to disk on that computer.
- **How others reach it.** Members connect over plain **HTTP with JSON bodies**. There are no WebSockets and no custom ports besides the one the room listens on. Updates arrive by **long polling**: a request waits up to 30 seconds for news.
  - Anything that can forward HTTP or TCP can carry a room: a LAN, a VPN, a virtual LAN (ZeroTier, Tailscale…), a tunnel (frp, ngrok…) or a reverse proxy.
- **Changes.** A change is a list of **operations on paths** into the project. The room applies changes in arrival order and numbers them (`seq`). Every member applies them in that order, so everyone ends with the same project.
- **Presence.** Where members are, what they select and what they are editing is not part of the project. It travels with polls.

## Where the room listens

| Setting | Default | How to set it |
| --- | --- | --- |
| Listening address | `0.0.0.0` (every network) | Share dialog → Network settings → *Listen on*, or `VNE_COLLAB_BIND` |
| Port | `5280`; the next free port is tried if it is taken, up to 20 ports | Share dialog → *Port*, or `VNE_COLLAB_PORT` |
| Public address | none | Share dialog → *Public address* (also while sharing), or `VNE_COLLAB_PUBLIC_URL` |

The **public address** is the URL that other people should use, such as a tunnel's address (`https://studio.example.net/` or `http://10.147.17.5:5280/`).

- It is listed first under *Addresses* and is used in the invitation text.
- The room itself does not contact it.

**Base path.** The room serves everything from `/`. A proxy may mount it under a path, for example `https://example.net/vn/` → `http://pc:5280/`, provided it strips that prefix when forwarding. Clients build every URL relative to the address they were given, so a prefix works.

## Endpoints

Every request and reply body is JSON. A request authenticates with the header `X-VNE-Token: <token>`; a `token` field in the body also works.

A successful reply is `{ "result": … }`. A failure has an HTTP status and the body `{ "error": "message", "code": "…" }`.

| Code | Status | Meaning |
| --- | --- | --- |
| `code` | 403 | Wrong room code |
| `rate` | 429 | Too many wrong codes from this address (10 per 10 minutes) |
| `locked` | 403 | The host is not letting new people in |
| `auth` | 401 | Unknown token: not joined, or removed by the host |
| `closed` | 410 | The room has closed |
| `host-only` | 403 | The method is only for the person sharing |
| `name` | 409 | The name belongs to a team person: join with their personal code, or pick another name |
| `update` | 426 | The client speaks an older protocol (join without `"protocol": 2`) |
| `denied` | 403 | A pushed change is not allowed for this member (see [Roles and assignments](#roles-and-assignments)); the body also has `detail` |

CORS is open: `Access-Control-Allow-Origin: *`, and `OPTIONS` requests get 204. Access is controlled by tokens, not by origins.

### `GET /collab/info`

This endpoint needs no token. A tool can use it to find out whether an address is a room. Reply (not wrapped in `result`):

```json
{ "app": "visual-novel-editor", "protocol": 2, "version": "1.4.0", "room": { "name": "Like Human", "open": true } }
```

### `POST /collab/join`

Request:

```json
{ "code": "7K2QXR", "name": "Ben", "kind": "desktop", "protocol": 2 }
```

- `kind` is `desktop` (an editor) or `browser`.
- Codes are six characters from `A–Z` and `2–9` (no `I`, `O`, `0`, `1`); personal codes have seven. Case does not matter.
- The code decides the role: the editor, writer and viewer codes give that role; a team person's personal code gives their name and role (`name` is then ignored).

Result:

```json
{
  "token": "…", "member": { "id": "mem_…", "name": "Ben", "color": "#4fc3f7", "kind": "desktop", "joined": 0, "online": true, "presence": null,
    "role": "writer", "perms": ["dialogue", "manuscript", "comment", "tasks"], "personId": "per_…" },
  "seq": 42, "project": { "…": "the whole project" }, "members": [ … ], "presenceVersion": 7, "savedSeq": 40,
  "room": { "id": "uuid", "name": "Like Human" }
}
```

Keep `token`. A token stays valid until you leave, the host removes you, or the room closes.

### `POST /collab/push`

Send one change:

```json
{ "cid": "chg_unique_id", "label": "Move Mika", "ops": [ … ] }
```

- The result is `{ "seq": 43 }`.
- The room ignores a `cid` it has already applied from you and returns `{ "seq": …, "duplicate": true }`. Retrying after a lost reply is therefore safe.
- Send a member's changes one at a time, in order.
- A change the member may not make is refused as a whole with status 403, code `denied` and `detail` (`{ "reason": "perm" | "assigned" | "manage" | "author", "perm"?, "nodeId"?, "chapterId"?, "assignees"? }`). Drop it from your pending changes and rebuild your copy from the confirmed project plus the remaining pending changes.

### `POST /collab/poll`

Request:

```json
{ "since": 42, "pv": 7, "wait": 25000 }
```

The reply comes as soon as there are changes after `since`, or presence newer than `pv`. Otherwise it comes when `wait` runs out (at most 30000 ms).

```json
{
  "seq": 44, "savedSeq": 40, "presenceVersion": 8,
  "changes": [ { "seq": 43, "member": "mem_…", "cid": "chg_…", "label": "Move Mika", "ops": [ … ], "time": 1764300000000 } ],
  "members": [ … ],
  "requests": [ … ],
  "closed": true
}
```

| Field | When it is present |
| --- | --- |
| `changes` | There are changes after `since`. Your own changes are included: use `cid` to tell which of your pending changes the room has numbered. |
| `project` | The log no longer reaches back to `since` (it keeps the last 5000 changes). It is the whole project instead of `changes`: replace your copy and send your pending changes again. |
| `members` | Presence changed after `pv`. Store the new `presenceVersion`. Members carry `role`, `perms` and `personId`. |
| `requests` | Sent with `members`: access requests, all of them for the host and the member's own for everyone else. |
| `closed` | The room has closed. |

A member who has not polled for 40 seconds is shown as offline.

### `POST /collab/presence`

```json
{ "presence": { "nodeId": "scn_boot", "selection": ["lyr_009"], "cursor": { "x": 640, "y": 300 }, "editing": { "kind": "line", "id": "lin_1" } } }
```

- **`nodeId`**: the story node the member has open, or null on the story graph.
- **`cursor`**: in stage pixels of that scene.
- **`editing`**: what the member is changing right now. `kind` is `layer`, `line`, `text` or `node`. Editors treat it as a soft lock: they show it and refuse to start dragging the same element.
- **Limits**: send at most about 10 updates a second. Strings are cut to 80 characters and selections to 50 ids.

### `POST /collab/save`

Writes the room's project to disk on the host's computer. The result is `{ "time", "seq" }`; afterwards `savedSeq` equals `seq`.

### `POST /collab/leave`

Leave the room. The token stops working.

### `POST /collab/request`, `/answer`, `/setRole`, `/bindPerson`, `/invites`, `/history`

Methods added in protocol 2:

| Method | Body | Who | Result |
| --- | --- | --- | --- |
| `request` | `{ "kind": "node" \| "chapter" \| "role", "target"?, "role"?, "message"? }` | any member | the request (`{ id, member, name, time, kind, target, role, message, status: "pending" }`) |
| `answer` | `{ "id", "approve": true }` | host | the request with `status` `approved` or `denied`. Approving changes nothing by itself: the host's editor then assigns the scene or changes the role through a normal change |
| `setRole` | `{ "memberId", "role": "editor" \| "writer" \| "viewer" \| "custom", "perms"? }` | host | the member, with the role for this session (team people follow `project.team.people`) |
| `bindPerson` | `{ "memberId", "personId" }` | host | the member, now that team person |
| `invites` | `{}` | host | `[{ "code", "role", "personId"?, "name"? }]`: the three role codes and one personal code per team person |
| `history` | `{ "member"?, "limit"? }` | any member | `{ "events": [{ seq, member, name, color, label, time, nodes }], "people": [{ id, name, color, online }] }`, newest first |

### `POST /collab/api/<method>`

A few editor host methods are available to members:

| Method | Notes |
| --- | --- |
| `info` | Editor info for a browser member. No token needed. |
| `assets.import` | `{ files: [{ name, dataBase64 }] }`. Files must be sent as data; entries with only a path are refused. The files are added to the host's `assets/` folder. The result lists the new assets: add them to the project with a change. |
| `assets.missing` | `{ assets }` → the ids whose files are missing. |
| `modules.list` | The project's modules. `baseUrl` is relative to the room. |
| `project.save` | Same as `/collab/save`. |
| `elementPresets.list`, `effectPresets.list`, `library.list` | Always `[]`: preset libraries belong to each person. No token needed. |

Everything else answers `host-only`.

### `GET /collab/f/<token>/<root>/<path>`

Files members may read, with `Range` support for audio and video:

- Root `0` is the project folder. Asset URLs are `collab/f/<token>/0/<asset.path>`.
- Other roots are module folders, as returned by `modules.list`.
- The project's private `.vne/` folder (autosaves, backups, editor state) is never served.

### `GET /`

The editor itself, for people who join from a web browser. The page loads `collab/boot.js`, which tells the editor it is in a room. Its address can carry the code: `http://192.168.1.20:5280/#code=7K2QXR`.

## Operations

A path is a list of segments:

- a string is an object key;
- `{ "id": "…" }` is the element with that id in an **id array**: an array whose elements are all objects with unique string ids, such as layers, dialogue lines, tracks, keyframes, blocks, characters or chapters.

Any other array is a plain value and is replaced as a whole.

| Op | Fields | Effect |
| --- | --- | --- |
| `set` | `p`, `v` | Write `v` at `p`. The last segment is an object key, or `{id}` to replace a whole element. |
| `del` | `p` | Delete the object key at `p` (or the element `{id}`). |
| `ins` | `p`, `v`, `after` | Insert element `v` into the id array at `p`. It goes after the element `after`, at the start when `after` is null, or at the end when `after` is no longer there. Ignored when an element with that id exists. |
| `rm` | `p`, `id` | Remove the element `id` from the id array at `p`. |
| `ord` | `p`, `ids` | Put the listed elements in this order, in the places those elements occupy. Unlisted elements keep their places. |

An operation whose path no longer exists is skipped (for example, a property of a layer someone else deleted). Operations are plain JSON; `packages/core/src/collab.ts` has `diff`, `applyOps` and `undoOps`.

## Keeping a copy in sync (clients)

1. After joining, `confirmed = project` and `seq = seq`.
2. **Local edits.** Make the edit on your working copy. Compute its operations, add them to `pending` with a new `cid`, and push them in order.
3. **Polling.** Apply each change in the poll result to `confirmed`.
   - If the change is one of yours (same member id and `cid`), drop it from `pending`.
   - When any change came from someone else, rebuild the working copy as `confirmed` plus every pending change.
4. **Network errors.** Keep `pending`, retry with backoff, and poll from the same `seq`. The room drops duplicates.
5. **Undo.** Undo only your own changes. Apply the inverse operations, but skip a value that someone else has changed since; compare the current value with the one your change wrote.

## Adding a transport to the editor

A tool can give rooms addresses of its own, such as `mylan://studio`, or carry the messages over something else than HTTP. To do this, register a transport in the editor page:

```js
const remove = globalThis.vneCollab.registerCollabTransport({
  id: 'mylan',
  accepts: (address) => address.startsWith('mylan://'),
  create: (address) => myTransport(address), // same methods as HttpTransport in packages/editor/src/collab/transport.ts
});
```

- Registered transports are tried before the built-in HTTP one.
- A module can do this from its editor code (`editor` entry of its manifest).
- The interface is typed as `CollabTransportFactory` in `sdk/types/index.d.ts`. Since 1.4 a transport also has `call(token, action, body)` for the protocol 2 methods, and `join` sends `protocol: 2`.

For most tools this is not needed: an `http://` or `https://` address that reaches the room is enough.

## Roles and assignments

The room checks every pushed change against the member's role and the project's team data before applying it. The same rules (`checkOps` in `packages/core/src/team.ts`) run in each editor before a change is made.

- **Permissions** by path: `nodes/<id>` outside `data`, `edges` and `chapters` need `story`; scene data needs `scenes`, except dialogue layers' `props.lines` and choice layers' `props.text`, which need `dialogue`; `localization` needs `dialogue`; `assets` needs `assets`; `compositions`, `effectGraphs` and `behaviors` need `scenes`; `manuscript` needs `manuscript` (1.5; blocks under a chapter heading linked to a chapter follow that chapter's assignment); other top-level keys need `data`.
- **Roles:** editor has all eight permissions (`story`, `scenes`, `dialogue`, `manuscript`, `assets`, `data`, `comment`, `tasks`; `manuscript` since 1.5); writer has `dialogue`, `manuscript`, `comment`, `tasks`; viewer has none; custom has the listed ones. The host may do everything.
- **Assignments:** `project.team.tasks` entries `{ id, kind: "node" | "chapter", assignees: [personId…], status?, note? }`. A node's own assignees win over its chapter's; an empty list means open. Content of an assigned node may only be changed by its assignees (members whose `personId` is listed; `"host"` stands for the host).
- **Team data:** `team.people` and task `assignees` only by the host. Task `status` and `note` with the `tasks` permission, on the member's own or unassigned tasks. Comments (`team.comments`) with `comment`: new comments and replies must carry the member as `author` (`personId`, or `name` for members who are not team people); editing and deleting only by the author; `resolved` by anyone with `comment`.

## Security notes

- **Codes.** A room code allows joining. Change it with *New code* or turn off *Let new people join*. Removing a member revokes their token.
- **Modules.** A project's modules are code. Editors that join ask before running them; browsers run them inside the page only.
- **Disk access.** Members can never make the host read paths on its disk, list folders, run exports or change modules.
- **Encryption.** The room speaks plain HTTP. Across the internet, use an encrypted tunnel or VPN, or an HTTPS reverse proxy.
