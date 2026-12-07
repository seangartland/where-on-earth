# Brief: quarantine all 34 Cliopatria empire extents

Workdir: this clone, branch `empire-quarantine`. Zero em
dashes anywhere, including code comments.

Sean's ruling (2026-12-07 14:25 PT): empire borders change
over time, so every historical empire extent must be specific,
either drawn at its peak size (his preference) or labeled as
of a stated year. Until a deeper review validates each one,
ALL of them leave every game. Trigger: the shipped Holy Roman
Empire (1250 slice) excludes Bohemia entirely.

The set is exact: the 34 extents in assets/extents.json whose
source names Cliopatria. Census taken 2026-12-07 from prod
main 85fac64: achaemenid-empire, austro-hungarian-empire,
aztec-empire, bohemia, british-empire, byzantine-empire,
confederate-states, czechoslovakia, east-germany,
empire-of-alexander, first-french-empire, han-dynasty,
holy-roman-empire, inca-empire, japanese-empire, mali-empire,
maurya-empire, mongol-empire, mughal-empire,
neo-assyrian-empire, ottoman-empire,
polish-lithuanian-commonwealth, qing-empire,
republic-of-texas, roman-empire, seljuk-empire,
songhai-empire, soviet-union, spanish-empire, tang-dynasty,
timurid-empire, transylvania, umayyad-caliphate, yugoslavia.
Re-derive the set from the source field at build time and
report any difference from this list; do not hand-wave a
mismatch.

Do it the way the 2026-12-06 extent quarantine shipped
(main e147117): move the entries from assets/extents.json
into assets/extents-quarantine.json (which already holds the
5 judgment-call extents; they stay), regenerate both Draw
pools from the merged bank with the repo's own tooling, and
verify: extents.json holds no Cliopatria source, both pools
contain none of the 34 ids, the quarantine file holds
5 + 34 = 39 entries, and no other extent changed (diff the
remaining entries against prod main byte for byte). The
client heal mechanism for stored Sketch sessions already
exists and needs no change; confirm it still passes its
tests.

Deliverables: the change committed in phases on this branch
and pushed to the github remote (if the sandbox blocks git
writes, leave the tree complete and say so),
REPORT-EMPIRE-QUARANTINE.md with the before and after counts
(extents total, main pool, small pool) and the verification
results. Full suite: only the 3 pre-existing sharp failures
acceptable. Do NOT merge or deploy: the check-back deploys
only after confirming Sean's in-progress Sketch session for
today is complete, per his mid-day pool-change guardrail.
