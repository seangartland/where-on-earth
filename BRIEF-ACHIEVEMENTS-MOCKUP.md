# Brief: mockup, achievements badge grid page plus modal (design only)

Workdir: this clone, branch `achievements-mockup`. DESIGN ONLY:
no app code changes. Zero em dashes anywhere.

Sean shared an inspo screenshot (a 3-column grid of heraldic
badges, earned ones in full color with bold names, unearned in
gray) and approved a mockup of that take for Where on Earth's
achievements. The page would replace the cabinet list, reached
from the Record page inside the new paged Passport, so it wears
the Passport's cream paper treatment.

## Source data (use the real definitions)

account-worker/src/progression.js, the ACHIEVEMENTS table: each
entry is [id, category, name, condition, reward]. Categories:
consistency, precision, breadth, seasonal. Rewards are strings
like title:day-tripper, card:return-ticket, motif:star,
topper:santa-hat, or null (the three referral achievements).
Use the real names and conditions in the mockup.

## Deliverable

One self-contained MOCKUP-ACHIEVEMENTS.html at 390px wide with
three labeled sections, plus captures in shots-ach/ (use the
capture harness pattern from any sibling woe workdir; run it in
the FOREGROUND and view the captures yourself):

1. THE PAGE: cream Passport page chrome (back chevron top left,
   X top right, the compact icon button, no text label), the
   title Achievements and an earned count line (e.g. 9 of 22).
   A 3-column grid of badges for the full real list. Frame
   family per category, your design call, stated in the file:
   e.g. consistency a shield, precision a wreath, breadth a
   banner shield, seasonal its own frame. Each badge carries a
   simple two-tone glyph (inline SVG: a plane, a stamp, an eye,
   a globe, a ticket, etc.) in the game's navy and gold. Earned
   badges in full color with the name in dark text under them;
   unearned in flat gray with the name in gray. Two of the
   hardest (Perfect Itinerary, Around the World) shown as SECRET:
   a plain silhouette badge, the label "Secret", no glyph detail.
2. THE MODAL, three states shown as separate framed captures:
   a. Earned with a reward (Sharp Eye): big badge in color, the
      name, the condition ("Earn 10 bullseyes"), an "Unlocks"
      line naming the reward in player words ("Title: Sharp
      Eye"), and the earned date.
   b. Unearned with progress (Regular Route): gray badge, the
      condition, a progress line ("17 of 25 Dailies"), and the
      Unlocks line for its card reward.
   c. Secret: silhouette badge, the word Secret, one line
      ("A hidden achievement. Keep playing to reveal it."), no
      condition, no unlocks line.
   The modal closes with the compact X at its top right.
3. A one-line tradeoff note under each section, in the file.

Realistic state: pretend the player has earned the first 9 or so
(through Sharp Eye) so the grid mixes color and gray naturally.

Commit the HTML and captures on this branch and push to the
github remote. Write a short REPORT-ACHIEVEMENTS-MOCKUP.md:
the frame-per-category mapping, which entries you marked secret
and why those, and the capture results.
