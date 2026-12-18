# Review files, drafts and alternatives

[Worker guide](../AGENT.md) · [Automatic resume](resume.md) · [Try the sample board](https://azclw112.github.io/dayhull/)

## Give the person something to review

1. Read `dayhull_context`. Use the current `goalVersion` and a stable task key.
2. Share a file with `dayhull_file` using `name` and `base64`, or import it through the shell. Keep binary content out of the card itself.
3. Put the **returned manifest object** in the top-level `files` array of `dayhull_ask`. Use `references` for supporting files. Each array takes one to eight files. The full manifest must match the one this worker received, including digest, type, name, size and ID.
4. Read the exact card and revision after the answer. Save your checkpoint and acknowledge the round. If asked to revise, keep the same key, set `previousRevision` and describe exactly what changed. Attach the revised file to the new round. Earlier rounds retain their own files.

From the checkout, these commands import a file and export an existing one. Replace the filename and ID with your own. Export requires a new path and never overwrites an existing file.

```sh
bun run worker writer attach --file report.pdf
bun run worker writer export --id REPLACE_WITH_FILE_ID --file reviewed-copy.pdf
```

The local board accepts up to 12 MiB per file. Use the shell above 2 MiB. The MCP upload takes up to 2,800,000 base64 characters. A read uses `{"id":"…","offset":0}` and returns the manifest, offset, base64 for up to 12 KiB, and the next offset. Continue until `next` is null. Decode each chunk separately and check the final byte count and SHA-256 digest. A worker can retrieve files associated with its worker name. Browser uploads are staged until the message, assignment or answer commits.

The viewer supports PDF, JPEG, PNG, WebP, MP3, WAV, Ogg audio, WebM audio, M4A, MP4 video, MOV and UTF-8 TXT, MD, JSON and CSV. Codec support depends on your browser. The PDF reader renders pages locally, supports zoom and text extraction, and lets you start a change request with the page number. Some PDF features and fonts may be unavailable. Plain text preview is limited to the first 200,000 bytes. Treat all files as untrusted.

On a live board you can paste or drop files into supported composers. The microphone button asks permission on click. Stop, listen, then attach or discard the recording. Only sending the draft makes the note available to the worker. A worker or its host needs its own support for understanding audio. The standalone demo never requests microphone access.

## Prepare a draft

This is a complete example of `dayhull_ask`. Adjust the goal version after reading context. Only use real recipients where authorized.

```json
{
  "goalVersion": 1,
  "key": "sample-reply",
  "title": "Check the first support response",
  "question": "Does this give the reader one step to try?",
  "why": "A reusable reply can help the team resolve missing headers.",
  "ifWaits": "The next support shift will still write its own replies.",
  "area": "Support",
  "stream": "First responses",
  "effort": "2m",
  "impact": "medium",
  "aligned": true,
  "body": {
    "type": "review",
    "draft": "Put the column headings back in row one and try again. If it stops, send just the error code.",
    "email": {
      "kind": "reply",
      "from": "Pilot team <team@example.org>",
      "to": ["Test studio <studio@example.org>"],
      "subject": "Re: The first row",
      "thread": [
        {"from":"Test studio <studio@example.org>","sentAt":"2027-03-08T09:00:00Z","text":"Which row should hold the headings?"}
      ]
    }
  }
}
```

The four `email.kind` values are `new`, `reply`, `forward` and `follow-up`. Optional `cc` and `bcc` are arrays. The interface displays the recipients and up to twelve earlier messages. The user can edit the subject and draft before returning it. For a report, omit `email` and use `kind: "report"` on the review body.

- `ok` approves the displayed version. Use the complete `edited` draft and subject if returned.
- `change` carries feedback and may include `edited`, `files`, `variations` or a one-based `fromChoice`. Review the exact version and bring back the revision.
- A draft approval alone never authorizes sending mail. DayHull has no mail delivery endpoint.

## Compare options

Replace the previous example’s `body` with the following object. You can also add a single file manifest as `file` on each option.

```json
{
  "type": "decide",
  "compare": true,
  "recommend": 2,
  "options": [
    {"label": "Direct", "draft": "Try the sample catalog", "note": "The call to action is clear."},
    {"label": "Reassuring", "draft": "Try importing before sharing your data", "lens": "Support"}
  ]
}
```

Send two to eight distinct choices. Use `label`, plus optional `lens`, `draft`, `note` and `file`. A choice is one-based in the original array even if the display highlights the recommendation first. If the person asks for more like this, start from `fromChoice` when provided. Honor `variations.what`, `count` and `lens`. Lenses can be `today`, `rivals`, `eras`, `mixed` or `custom` with an additional `custom` description. Return the new set on the same card.

For input use `{"type":"provide"}`. Set `kind` to `file` when an attachment is necessary, `access` for confirmation of a sign-in performed elsewhere, or `errand` for a real-world step. Never request a password, token or one-time code.

## Messages and measurements

`dayhull_chat` with no arguments lists open conversations. Use `{"chatId":1}` to read a specific thread. Each waiting number is a separate human turn. A reply can include the same `files` or `options` format as above.

```json
{"chatId":1,"replyTo":3,"key":"reply-to-3","text":"I recommend the shorter draft because it asks for one action."}
```

Use the return key unchanged on a retry. The shell equivalents are `bun run worker writer chats` and `bun run worker writer chat < message.json`. Messages beginning with `/v` can carry a structured request for variations. A model selection names a locally configured preset. The linked adapter is responsible for the actual model invocation.

`dayhull_usage` or `bun run worker writer usage < measured.json` records an increment. Use a new ID per measurement, reuse it only for identical retries and omit the report if the host provides no reliable count. The numbers below are fictional.

```json
{"id":"run-2-step-3","kind":"card","model":"example","cardId":4,"session":"run-2","fresh":1100,"cached":400,"output":200,"calls":1,"durationMs":6200}
```

Use a non-sensitive local label for `session`. Keep real client session IDs out of reports. Kinds are `card`, `chat`, `scheduled`, `subagent` and `other`. `fresh` excludes cached reads. Optional `limit` has `name`, `usedPercent`, `windowMinutes` and `resetAt` in Unix milliseconds for a current window. DayHull does not scrape provider accounts.
