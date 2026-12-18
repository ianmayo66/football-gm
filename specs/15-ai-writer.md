# Spec 15: The AI writer, the press room, league columns and agent talks

Ian approved this on 2026-12-17 ("yes implement all of them": the on-device AI writer from the round 2 ideas). Text only: no voices (Ian turned down recorded and generated voices before).

## 1. What it is

An optional language model that runs on the player's own graphics chip (WebGPU) inside the browser. It writes the weekly league column, judges typed press conference answers for tone, and speaks for player agents in contract talks. Nothing typed leaves the device.

Everything it powers also works without it: built-in rules judge answers, templates write the column, and agents use built-in lines. The game never waits on the model to move forward.

## 2. The press room

- After every regular-season and playoff game the user plays, a postgame press conference opens (Home alert, More > Press room). It stays open until the user's next game is played; unanswered questions simply lapse with no effect.
- **TEST:** the conference is created once per game and reopening it returns the same questions.
- **TEST:** the next game closes the old conference.
- Answers are logged and appear in News (Stories, tag "Presser") with the headline and the quote.

## 3. Questions

- Three questions (`PRESS.questions`), each from a different fictional reporter and outlet.
- The first is always about the result (win, or loss/tie). The other two are drawn, weighted by how newsworthy they are this week, from: the star of the game (big day), a struggling player (2+ interceptions or a lost fumble), an unhappy 70+ player (Unhappy or Furious mood), an injured 70+ player from this game, a 78+ player in his final contract year (not in the playoffs), the owner's goal (team under .500 after 3+ games), and the next opponent (more likely for a rival).
- **TEST:** never two questions about the same player; same seed, same questions.

## 4. Tone and effects

a. Tones: Accountable, Confident, Praising, Measured, Evasive, Fiery, Blaming, Cocky, Hostile.

b. The built-in judge reads the answer with word lists and patterns (`core/press/tone.ts`). An empty or 3-word answer is Evasive. **TEST:** swearing or attacking the reporter is always Hostile.

c. With the AI writer on, the model judges first (JSON: tone, why, headline, room reaction). The worker accepts the model's tone only if it is one of the nine; otherwise the rules judge. **TEST:** an answer the rules find Hostile stays Hostile whatever the model says.

d. Effects come from the table `PRESS_EFFECTS` (question kind x tone) in config, never from the screen:
- mood points on the player asked about (only when the question names one),
- mood points on the whole roster,
- owner approval (the coach's patience), now.

e. Mood effects become a "PRESS" mood factor for `PRESS.effectWeeks` game weeks, user's team only. Stacking is capped at ±`playerMax` for one player's own effects and ±`teamMax` for roster-wide ones. **TEST.**

f. Owner approval moves at most ±`ownerPerAnswerMax` per answer and ±`ownerSeasonMax` per season from press. **TEST.**

## 5. League columns

- After each regular-season week, one of three fictional columnists (Walt Brennan, old-school; Nia Castillo, analytics; Jimmy Price, hot takes) writes a column, shown in a newspaper layout (More > The column), any week of this season can be read.
- The worker builds a list of facts from the weekly recap data (every final score, top performances, leaders, milestones, storylines, power rankings, the user's team and next game). **TEST:** facts include every score and the reader's team.
- With the AI writer on, the model writes the column live (streamed on screen) from those facts only, and the result is saved on the device (IndexedDB `fgm-ai-writer`) so the column reads the same next time. "Write it again" asks for a new one. Without the writer, or if the draft is unusable (**TEST:** too short or empty), the built-in template column is shown.

## 6. Agent talks

a. Every player has one of six fictional agents, each with a style, fixed for his career.

b. In the re-signing offer and the free agency offer dialogs, the agent appears under the player's own line. With the writer on, the agent comments on where talks stand in his style (never stating a dollar amount, years or a percentage: **TEST** numbers are scrubbed). Without it, a built-in line by situation.

c. The user may type one pitch per player per league year, to a free agent or to his own player whose deal is up for extension (final two seasons). **TEST.** It is graded Great / Good / Flat / Bad (by the model, or by the rules: matching the player's trait is Great, respectful is Good). **TEST:** a pitch the rules find insulting stays Bad. On the user's own team, the grade adds a mood effect (`AGENT_PITCH`) for `PRESS.effectWeeks`; for free agents it is conversation only (moods don't drive free agency offers).

## 7. The engine

a. WebLLM (Apache 2.0) in a Web Worker. Library code loads only when used (separate chunks); the model downloads from Hugging Face only when the player picks it in Settings > AI writer, then the browser keeps it.

b. Two models: Quick (Llama 3.2 1B, about 0.9 GB) and Best (Llama 3.2 3B, about 2.3 GB); the 16-bit version is used when the graphics chip supports it, the 32-bit one otherwise. Settings can switch or remove the model (removing frees the space).

c. Prompts and readers are in `ui/ai/prompts.ts` and are unit tested; every reader falls back to the built-in result.

d. A badge on each screen says who wrote or judged it (AI writer on this device, or built-in), with a link to Settings.

e. Test hook: `localStorage["fgm-ai-fake"] = "1"` replaces the model with a stand-in that writes from the prompt's own facts, so screens can be checked in a browser without a graphics chip.

## Open questions

- None blocking. The real model download could not be tried in the build container (Hugging Face is blocked there); it needs a try on the Vercel preview with Chrome or Edge.
