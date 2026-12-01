# Working together

**English** · [简体中文](collaboration.zh-CN.md) · [User guide](README.md)

Several people can edit one project at the same time. One person **shares** the project: their computer keeps it and saves it. The others **join**, from their own editor or just from a web browser, and everyone's changes show up for everyone right away.

## Share a project

1. **Open the dialog.** Open the project and click the people icon in the top bar (left of Undo), or use the command palette: *Share this project*.
2. **Start.** Enter your name and click **Start sharing**. The project is saved first.
3. **Invite.** Send the others the **room code** and one of the **addresses**. **Copy invitation** copies a ready-made message with both, plus a browser link.

Keep the editor open while people work: the project lives on your computer. **Save** (Ctrl/⌘+S) writes it there, and anyone in the room can save. Closing the project or clicking **Stop sharing** saves it and ends the room.

From the same dialog you can:
- **Members:** see who is in the room and remove someone;
- **Let new people join:** stop new people from joining;
- **New code:** make a new code;
- **Public address:** set it (see [Over the internet](#over-the-internet)).

## Join a room

- **From the editor.** On the start screen, click **Join a room**. It is also in the **+** menu next to the project tabs and in the command palette. Enter the address (for example `192.168.1.20:5280`, or paste the whole invitation link), the room code and your name.
- **From a web browser.** Open the address, or the link with `#code=…`. Enter your name and the code. Nothing needs to be installed.

What people who join can change depends on their **role** and on **assignments** (see [Roles, assignments and comments](#roles-assignments-and-comments-14)); with the editor code they can edit everything. Images and sounds they import are copied to the sharing computer. Joining a room needs version 1.4 or later of the editor.

Only the person sharing can:
- export games;
- install or remove modules;
- save scenes and characters to their preset library.

In a browser, the AI assistant is not available. Editors that join ask before running the project's modules, because modules are code.

## While working together

- **People.** The avatars in the top bar show who is here. Click them to see where everyone is and to jump to someone's scene.
- **Story graph.** A small avatar on a node shows who has that scene open.
- **Scene canvas.** You see the others' pointers and the elements they have selected, outlined in their color.
- **Locks.** An element someone is dragging cannot be grabbed at the same time. A dialogue line someone is typing shows *… is typing* and is read-only for the others until they leave it.
- **Same property.** When two people change the same thing, the later change wins, and you get a short notice.
- **Undo.** Ctrl/⌘+Z takes back **your own** changes only. If someone changed the same value after you, that part is left alone, and you are told.
- **History.** The History panel (🕘) lists your steps and, below them, **Team activity**: what the others did.
- **Connection.** If the connection drops, the dot in the top bar turns yellow. Keep working: your changes are sent when the connection is back.

## Roles, assignments and comments (1.4)

Open the **Team** window from the board icon in the top bar (or the command palette: *Team*). It has four tabs; the board and comments also work without sharing, as notes for yourself.

### Roles

| Role | Can change |
| --- | --- |
| **Owner** | Everything; the only one who manages the team and assignments (the person sharing) |
| **Editor** | Story graph, scene content, dialogue, the manuscript, assets, characters & settings, comments, task status |
| **Writer** | Dialogue lines, choice texts and translations; the [manuscript](manuscript.md) (1.5); comments; task status |
| **Viewer** | Nothing: looks, previews and follows along |
| **Custom** | Exactly the parts you tick: story graph, scene content, dialogue, manuscript, assets, characters & settings, comments, task status |

Everyone keeps seeing the whole project. A change someone's role does not allow is refused with a short message, and the room checks every change again, so an edited copy of the editor cannot get around it.

### Invitations

- **People** tab → **Team**: add the people you work with and give each a role. While the project is shared, each of them has a **personal code**: whoever joins with it gets that name and role, and work can be assigned to them. Changing their role takes effect at once.
- **Codes by role**: an editor code (the one in the Share dialog), a writer code and a viewer code, for people who are not on the team. **Guests in the room** shows who joined with them: change a guest's role for this session, or **Add to team**.
- Names of team people are reserved: someone joining with a shared code cannot take them.
- **New code** in the Share dialog replaces every code, personal ones included.

### Assignments

Right-click a scene in the story graph → **Assign to** to give it to one or more people, or assign a whole chapter in the **Board** tab under *Chapters* (scenes with their own assignment keep it). Only the assigned people and the owner can change an assigned scene; others see it with a lock and a banner, and can click **Request edit access**. The owner gets the request (a notice and the **People** tab) and approves or denies it: approving assigns the scene to the person (adding them to the team if needed). People can also **Ask for more access** for a different role. Unassigned scenes are open to everyone whose role allows the change.

### Board

The **Board** tab shows every scene by status: *To do*, *In progress*, *In review*, *Done*. Drag a card to change its status (your own or unassigned scenes; the owner can move all), filter by chapter or person, and double-click a card to open the scene. The status, assignees, open comments and a lock also show on story graph nodes.

### Comments

Right-click a story node, an element (on the canvas or in the layers list) or a dialogue line (its **⋯** menu) → **Add comment**, or use the comment button in a scene's header. Comments can be replied to and resolved; authors (and the owner) can delete their own. The **Comments** tab lists them by scene, open or resolved, and clicking one goes to what it is about. Comments, the team and assignments are saved with the project and are left out of exported games.

### Changes

The **Changes** tab lists every change made in the room, newest first, with who made it and which scenes it touched. Pick a person to see only their changes.

## Networks

**Same network.** Others can reach you on the same Wi-Fi or office network. The dialog lists your network addresses; use the one that is not *this computer only*.

The first time you share, macOS or Windows may ask whether the editor may accept incoming connections. Allow it on private networks.

### Over the internet

Your computer usually cannot be reached from outside your network. Some ways to connect:

- **Virtual network.** Use a tool such as ZeroTier, Tailscale or a similar service. Everyone's computers then act like one local network, and you use the address the tool gives your computer.
- **Tunnel or proxy.** Use a tunnel (frp and similar) or a reverse proxy. Enter the address it gives you as the **Public address** in the share dialog. It is then listed first and used in invitations.

The room uses plain HTTP on one port (5280 by default), so any tool that forwards a port or HTTP works. Across the internet, prefer an encrypted connection (a VPN-style tool or HTTPS). The port, the listening address and the public address can also be set before starting, under **Network settings**.

For tool authors, the full protocol is in [docs/collab/PROTOCOL.md](../collab/PROTOCOL.md).

## Project files and Git

Since version 1.3.0 a project is saved as several files:
- `project.vne.json` holds settings, characters, assets and so on;
- `nodes/<id>.json` holds one story node each;
- your own view state goes to `.vne/editor.json`, which is not shared.

When two people change different scenes, Git merges their work without conflicts, and shared folders sync faster. Older projects switch to this layout the first time they are saved.
