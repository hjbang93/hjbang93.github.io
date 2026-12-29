# Coachbook

Sessions, client progress and movement review for personal trainers. English and Korean.
Static files with no build step; GitHub Pages serves this folder at `/coach/`.

    python3 -m http.server     # from the repository root, then open localhost:8000/coach/
    npm test                   # from coach/, needs Node 22+

| File | Job |
|---|---|
| `js/parse.js` | KakaoTalk text → proposed sessions, with flags for anything guessed |
| `js/learn.js` | Joint angles, and suggestions from the coach's earlier reviews |
| `js/video.js`, `js/pose.js` | Player, outline, angle tool, clip scan; MediaPipe Pose loader |
| `js/store.js` | All storage (IndexedDB) and backup. A server would replace this file |
| `js/schedule.js`, `js/clients.js`, `js/app.js` | Screens |

## How suggestions work

Each saved review keeps the frame's joint angles, the verdict and the cue. A new frame is compared
with reviews of the same exercise and position; up to five within 18° (root mean square per joint)
vote, closer ones counting more. Fewer than three reviews, or nothing similar, means no suggestion.
"Not right" lowers the weight of the reviews behind a suggestion.

## Limits

- Data stays in one browser. There are no accounts, so clients cannot sign in and devices do not sync.
- Angles are measured in the flat picture. They are only comparable between clips filmed from a similar side view.
- Videos are not kept, only the reviewed frame.
