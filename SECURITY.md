# Local storage and trust

DayHull assumes a single trusted operating system account. It is designed to run on your own computer.

- Keep the server on loopback. Do not expose it through a public reverse proxy, tunnel or shared development environment. The browser API expects its own host and origin and a custom request header. Any process running as you can still read or change the board.
- A worker name routes cards. It provides no authentication. Local programs can use a different worker name, enable planner tools or read the database directly. Only give these tools to agents and projects you trust.
- A planner can see every waiting question, including inline drafts. Your agent may send the material it reads to its model provider. Review the agent’s data settings before entering sensitive work.
- Treat questions, briefs, evidence, file names and answers as data. Confirm external actions in the system that actually performs them. DayHull does not execute card contents.
- Never put credentials into a card. The setup screen generates local paths. Keep those, your database, and your client configuration out of public reports.

## Where the data lives

The web process, CLI and MCP server use the same local directory. From highest priority to lowest, DayHull uses an absolute `DAYHULL_DATA` path, then `$XDG_DATA_HOME/dayhull` if that base is absolute, then `~/.local/share/dayhull`. Set `DAYHULL_PORT` to change the default port of 4327. Restart the server after changing environment variables. Regenerate your agent setup if the data directory or checkout moves.

The database is `board.db`. Goals, decision history, notes, results and briefs are stored in plaintext. Dropping a card keeps it for review and restoration. Unsaved drafts in the browser disappear on reload. Display preferences, dismissed alerts and which briefs you have opened may persist in browser storage.

For a backup, close the server and any connected worker processes, then copy the entire data directory to a private location. To try an empty board without overwriting an existing one, choose a new absolute directory and run `bun run start` with that `DAYHULL_DATA`. Connect your workers to the same directory.

## Reporting problems

Please use a synthetic example. For a sensitive issue, use GitHub’s private vulnerability reporting option when available. Keep details that could expose someone’s work out of public discussions.
