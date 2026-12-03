# Plan review: theme-notion-board-refusing-drop-1636

Verdict: approve. Returning no collision while the pointer is inside a refusing column reuses the cancel path that a
drop over nothing already takes (no move, origin place, `cancelled` announcement), so the fix is one check with no new
drop logic. Reading the columns through a ref keeps the collision detection stable. Leaving `lastOverId` untouched
keeps the gap fallback the issue asks to keep, and the third test pins it. Watch: the origin column always accepts, so
a card never cancels over its own column; hidden columns (no box) never match; branch coverage stays >= 90 %.
