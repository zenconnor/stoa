"use strict";
// npm postinstall — informational only.
//
// The Stoa skill is installed on first CLI run (see bin/stoa.js), for whichever
// coding agents are present. This runs at `npm install` time purely to give a
// heads-up in the one case the user can't otherwise tell: no supported agent is
// on the machine, so the skill won't be installed. It NEVER mutates anything and
// NEVER fails the install (always exits 0). Silence it with STOA_NO_SKILL_NOTICE=1.

try {
  if (!process.env.STOA_NO_SKILL_NOTICE) {
    const { agents } = require("./skills");
    if (agents().every((a) => !a.present)) {
      process.stdout.write(
        "\n  stoa-plugin: no Claude Code or Codex detected — the Stoa agent skill\n" +
          "  was not installed. Install one, then run `npx stoa-plugin` to add it.\n\n",
      );
    }
  }
} catch {
  /* never fail an install over a notice */
}
process.exit(0);
