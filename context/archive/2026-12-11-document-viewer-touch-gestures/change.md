---
change_id: document-viewer-touch-gestures
title: "theme-notion: DocumentViewer zooms and moves by touch like a photo viewer"
status: archived
roadmap_item: null
issue: 1739
branch: claude/document-viewer-touch-gestures
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent

An adopting app shows booking PDFs in `DocumentViewer` on a phone, often offline from a kept copy. Zoom works only
through the `+` button: a pinch zooms the whole page instead of the document, one finger cannot move a zoomed page,
and a page wider than the screen overflows to the left out of reach. The viewer should handle a document like a
phone's photo viewer: one finger drags it (with a glide after a flick), two fingers pinch it around the point between
them, a double tap zooms in on the tapped point or back to the fitted width (#1739).

## Context

- `themes/theme-notion/src/notion/Document.tsx`: the body is an `overflow-auto` region; zoom is an index into
  `DOCUMENT_ZOOM_STEPS` (50 % to 300 %); pages are `flex-col items-center` children, so a page wider than the area
  overflows on both sides and its left part cannot be scrolled to.
- The dialog is Radix `Dialog` (scroll lock on the page); the app sets no `touch-action`.

## Constraints

- Works offline (no new network or chunk), with any `PdfEngine`, for PDFs and images.
- Mouse, wheel and keyboard keep the browser's own scrolling; the zoom buttons keep working and step on from a
  pinched zoom.
- The page under the viewer must never zoom or scroll from a gesture on the document.

## Notes

- Research and frame skipped: one component, cause read directly in `Document.tsx` (centred overflow, no touch
  handling); the owner asked for the behaviour itself.

## Done

- theme-notion 0.59.0: `useDocumentGestures` and its pure helpers; `DocumentViewer` uses them, sizes images in
  pixels, keeps a zoom's point in place and lets a wide page scroll to both edges.
