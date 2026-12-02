# Access Part 2 · Cannulation techniques – live quiz

There are 9 questions in 3 rounds. They match the quiz slides in the Access Part 2 deck (version 7) and use code **2222**. The quiz runs on the same Firebase project as the escalation quiz, but keeps its data under `quiz/…`, so it never touches the escalation quiz (`lq/…`).

| Page | Link | Who uses it |
|---|---|---|
| Join | <https://yanyand86.github.io/livequiz/part2/?s=2222> | Staff phones, through the QR code on the slides |
| **Remote** | <https://yanyand86.github.io/livequiz/part2/remote.html> | **Your phone**: start each question, reveal, scores |
| Results box | <https://yanyand86.github.io/livequiz/part2/screen.html?s=2222> | A Web Viewer box on a results slide (read-only) |
| Big screen | <https://yanyand86.github.io/livequiz/part2/host.html> | Optional: the full presenter screen in a browser |
| Practise | <https://yanyand86.github.io/livequiz/part2/practice.html> | Staff on their own, with no live session |
| Test mode | <https://yanyand86.github.io/livequiz/part2/remote.html?local=1> | A dry run in one browser, with no Firebase |

## One-time: add the rules (about 2 minutes)

1. Go to the Firebase console, open the **livequiz-masterclass** project, then **Realtime Database → Rules**.
2. Find the end of the `"lq": { … }` block. After its closing `}`, type a comma `,`.
3. Paste everything from [`firebase-rules-block.txt`](firebase-rules-block.txt) on the next line.
4. Click **Publish**. The console warns you if a bracket or comma is out of place.

Anonymous sign-in is already switched on, because the escalation quiz uses it.

## On the day

1. On **your phone**, open **remote.html** and click **Create session**. It keeps code 2222, which matches the QR codes on the slides.
2. Staff scan the QR code on the slides and pick a nickname. Your phone shows how many have joined.
3. At each quiz slide, tap **Start round** (or **Next question**) on your phone as the slide's question appears.
   - Phones get 20 seconds, the same as the slide's countdown.
   - The quiz reveals by itself when time is up or everyone has answered.
4. After each round, tap **Round scores** (or **Final results** after round 3). If the Web Viewer box is set up, the results slide shows them live; otherwise read the top three from your phone.
5. Afterwards, tap **Download results (CSV)**, then **End session**.

## Results inside PowerPoint (Web Viewer)

1. In desktop PowerPoint, go to **Insert → Add-ins (Get Add-ins)**, search for **Web Viewer** and add it. If the store is blocked, the Trust doesn't allow add-ins: use your phone's results instead.
2. On each **Round results** slide, go to **Insert → My Add-ins → Web Viewer**, enter `yanyand86.github.io/livequiz/part2/screen.html?s=2222` and click Preview, then drag the box over the dashed area.
3. In Slide Show, the box shows the live leaderboard, then the podium after round 3. It doesn't need any clicks.
