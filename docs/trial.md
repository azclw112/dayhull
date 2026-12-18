# Try automatic resume without a model

From a DayHull checkout with dependencies installed, run this on macOS or Linux.

```sh
bun run try-resume
```

Open the printed loopback URL. Look for **Temporary trial**. The weather card shows the same fictional forecast as the demo and never requests your location. Leave the terminal running.

1. Open **Trial · ID at signup?** Choose either signup flow. The optional **short** preset selects a shorter scripted draft.
2. Watch **TrialProduct** pick up the answer and report progress. A new process prepares the matching copy and returns the same card for review after a few seconds.
3. Reopen the card and choose **Looks good**. A second process records the result. To try another round first, request changes. The worker always returns a fixed short version.
4. Press **Ctrl+C** in the terminal to stop the server and delete its temporary directory. Rerun the command for a fresh trial.

The board, SQLite storage, delivery queue, stdio launcher and worker API are real. The [worker](../scripts/trial-worker.ts) handles only the seeded decision. It verifies the delivery, reads the saved answer, acknowledges pickup, then asks again or finishes. It uses no model, credentials or provider settings. Free text never becomes a command. Keep personal data out of this disposable board.

The [launcher](../scripts/try-resume.ts) creates a new local directory, home, binding and port for every run. It ignores your normal board and linked workers. A force quit or power loss can leave a `dayhull-trial-*` directory in system temporary storage.

For an existing agent session, see [automatic resume](resume.md).
