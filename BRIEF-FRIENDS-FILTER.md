# Brief: post-match results list shows only friends who played

Workdir: this clone, branch `friends-results-played-only`.
Zero em dashes anywhere, including code comments and UI copy.

Sean's ruling (2026-12-07 14:28 PT): "We don't need to show
friends who haven't played yet in the post match results
list."

Scope: the friends list on the Daily results screens, both
games (Sketch and Pin share one friends system, and this is a
results-list rule, so it applies to both results surfaces the
same way; if you find the two render through one shared path,
change it once there). Friends who have not played the round
(or the day, matching however the list is keyed today) do not
appear in the list at all. What stays exactly as it is:
- The empty state: when no friend has played, the line "No
  friends have played this round yet" still shows.
- The invite prompt at zero friends.
- Every other surface that lists friends (the Passport
  Friends page, the Daily hub, friend profiles): unchanged.
  This rule is only about the post-match results list.
- The server read keeps returning all friends with played
  state; the filtering is a display rule. Do not change the
  worker or the API shape.

Superseded behavior, so you do not preserve it by accident:
the 2026-12-06 fix made the Sketch results list show all
friends with their played state. That is what this ruling
replaces, for the results list only.

Tests: update or add tests so the results list rendering is
covered for three cases: a friend who played appears, a
friend who has not played does not, and zero played friends
shows the empty line. Full suite: only the 3 pre-existing
sharp failures acceptable.

Deliverables: the change committed in phases on this branch
and pushed to the github remote (if the sandbox blocks git
writes, leave the tree complete and say so),
REPORT-FRIENDS-FILTER.md naming the files and render path
changed and the test results. Do not merge or deploy; the
check-back does that.
