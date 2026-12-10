# Visual review checklist

Run per release, in both themes, on one phone and one desktop. The automated suite covers what can be measured; this list covers what needs a person. Each line names the criteria it guards (`docs/quality-bar.md`).

1. Slow full orbit at pitch 55: no shimmer, no popping walls, shading consistent. (C2, C10)
2. Pinch from zoom 17 to 22: level-of-detail changes are not abrupt; labels do not flicker. (B5, L3)
3. Top-down overview: every store boundary is visible; nothing looks flat or merged. (C1, C4, C5)
4. Start a route: the line is clearly on the floor, passes behind blocks and can still be traced. (R1, R2)
5. Step through every step: turns appear on the correct side, the next turn is visible, no camera swing over 180 degrees. (M4, M5)
6. Walking view: the route ahead is visible, labels are readable, no block fills the screen. (M2, L3)
7. Switch floor up and down ten times quickly: no stuck half-faded floor, the direction cue is clear. (F1, F2)
8. Stacked view of a three-floor route: connectors line up and the route reads as continuous. (F4, F5)
9. Open and drag the phone sheet: the route reframes once after it settles, attribution stays visible. (M3)
10. OS reduced motion on: no pulse, no camera animation, no sheen. (M7)
11. Keyboard only: reach the map, move it, pick a store from the list, start a route, change floor, leave the map. (A2)
12. Screen reader (VoiceOver and TalkBack): the map has a name, the store list is read, a floor change is announced. (A1, A4)
13. 200% browser zoom and large system text: markers and tags do not clip. (L7, A6)
14. Sunlight check on a phone at full brightness: route and labels still legible in the light theme. (C6, C7)
15. Side by side with any reference screenshots kept outside the repository: list what is weaker here.

When the golden set changes, look at every changed image in the Playwright report (`playwright-report/index.html`, or the `visual-diffs` artifact from CI) before committing it.
