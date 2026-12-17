# DSL log viewer: user guide

The log viewer reads a log of a game session, shows it with its colours, adds up the damage and the attacks that were avoided, and lets you copy or
download the result as text, BBCode, HTML or a picture. It runs in your browser. Your log is read on your own computer and is not sent anywhere.

Open it at **https://dsl-log-viewer.shatteredarchive.com/**.

The page has two tabs: **JSONL Playback** for the log files the Shattered Archive client saves, and **Paste / Text Log** for text you copied from the
game or from another client.

## Paste / Text Log

1. Choose **Paste Text** and paste your log into the box ("Paste your MUD log here…"), or choose **Load File** and pick a `.log`, `.txt` or `.jsonl` file.
2. For pasted text, press **Render**. A file you load is shown as soon as it is chosen.
3. The viewer names the format it recognised and the number of lines: DSL raw log, Mudlet timestamped, plain text with a time of day (like `11:00a`),
   plain text, or plain text with colours. Tick **DSL color codes** if your paste uses the game's own colour codes.

Damage and avoided attacks are added up in every format. A log with times in it is split into rounds where there is a gap of a few seconds; a log without
times is split on blank lines or on the status line. The whole paste counts as one fight.

If your log is a `.jsonl` file, use the other tab: this tab shows a `.jsonl` file as raw lines of text.

## JSONL Playback

1. Choose a file (`.log`, `.txt` or `.jsonl`), or type an address into "or paste URL…" and press **Load URL**. A web address works only when the site that
   holds the file allows other pages to read it; if it does not, download the file and choose it instead.
2. Press **Show Whole Log** to see all of it at once (it opens in a new window), or **▶️ Start Playback** to watch it at the speed it happened.
3. While it plays: **❚❚ Pause** (then **▶ Resume**), **« Ns** and **Ns »** to jump back or forward a number of seconds, and **⏮ Exit Playback** to stop.
   The time shown is the time inside the log.

The Paste / Text Log tab has the same playback buttons (**❚❚ Pause**, **▶ Play**, **«**, **»**, **⏮ Reset**) when your log has times in it.

## What the viewer adds

- **Damage numbers** next to each damage line, coloured by size.
- **A round summary** after each round of a fight, and **a fight summary** at the end: who dealt how much to whom.
- **A Defences block** with the attacks that were avoided: dodge, parry, shield block, danger sense, slip and pit guard. For each pair of fighters it shows
  how many attacks were defended out of those that landed or were avoided, as a percentage. Attacks that missed outright are listed beside it and are not
  part of the percentage.

The damage figures are what the game's words imply (each word such as "hits" or "wounds" stands for a range, and the viewer uses the middle of it). A
fight of mostly weak blows therefore reads higher than the health it really cost you. Use the numbers to compare fights, not as an exact health count.

Three tick boxes switch the extras off: **Skip damage summaries**, **Skip round summaries** and **Skip inline summaries**. Tick **Skip damage summaries**
when you want the copy to be exactly the text of the log.

## Copying and saving

Under the log, the buttons give you the result as:

| Button | You get |
|---|---|
| **Copy HTML**, **Download HTML** | A web page with the colours, for posting or keeping. |
| **Copy BBCode**, **Download BBCode** | The log with colour tags for a forum post. Each line carries its own colour. |
| **Copy Plain Text**, and **Download Plain Text** (JSONL Playback only) | The text without colours. |
| **Copy as Image** (Paste / Text Log) | A picture of the log. |

What you copy is what you see: the damage numbers, the summaries and the Defences block are in it, unless you ticked the matching **Skip** box.

## Good to know

- Names in a log are shown as they are in the log. Think before you share a copy of a log that holds other players' names or private messages.
- The viewer does not change your log file and does not keep anything between visits.
- Nothing here affects the game.
