# Access Part 3 · Renal dialysis catheters – live quiz

There are 10 questions in 2 rounds. They match the quiz slides in the Access Part 3 RDC deck (slides 20–32) and use code **3333**.
Round 1 gives 30 seconds a question and Round 2 gives 20, the same as the countdown on each slide.

This is a copy of the Part 2 quiz app. It uses the same Firebase project and the same `quiz/…` rules, so **there is nothing to set up in Firebase**. Its own code (3333) keeps its answers apart from Part 2 (2222).

| Page | Link | Who uses it |
|---|---|---|
| Join | <https://yanyand86.github.io/livequiz/part3/?s=3333> | Staff phones, through the QR code on slide 20 |
| **Remote** | <https://yanyand86.github.io/livequiz/part3/remote.html> | **Your phone**: start each question, reveal, scores |
| Results box | <https://yanyand86.github.io/livequiz/part3/screen.html?s=3333> | A Web Viewer box on slides 26 and 32 (read-only) |
| Big screen | <https://yanyand86.github.io/livequiz/part3/host.html> | Optional: the full presenter screen in a browser |
| Practise | <https://yanyand86.github.io/livequiz/part3/practice.html> | Staff on their own, with no live session |
| Test mode | <https://yanyand86.github.io/livequiz/part3/remote.html?local=1> | A dry run in one browser, with no Firebase |

## On the day

1. On **your phone**, open **remote.html** and tap **Create session**. It keeps code 3333, which matches the QR code on the slides. The timer is set by the quiz (30 s, then 20 s).
2. Slide 20: staff scan the QR code and pick a nickname. Your phone shows how many have joined.
3. At each question slide, tap **Start round** (or **Next question**) on your phone as the slide appears.
   - Phones get the same time as the slide's countdown.
   - Phones reveal by themselves when time is up or everyone has answered. Click the slide to show the answer there too.
4. After question 5, tap **Round 1 scores** (slide 26). After question 10, tap **Final results** (slide 32).
5. Afterwards, tap **Download results (CSV)**, then **End session**.

## Results inside PowerPoint (Web Viewer)

1. In desktop PowerPoint, go to **Insert → Add-ins (Get Add-ins)**, search for **Web Viewer** and add it. If the store is blocked, read the top three from your phone instead.
2. On slides 26 and 32, go to **Insert → My Add-ins → Web Viewer**, enter `yanyand86.github.io/livequiz/part3/screen.html?s=3333`, click Preview, then drag the box over the dashed area.
3. In Slide Show, the box shows the live leaderboard, then the podium after round 2.

## Changing a question

Edit `sets/part3.json` (pencil icon on GitHub) and commit. Keep the option order: the slides show the letters A–D.
`answer` is the number of the right option: 0 = A, 1 = B, 2 = C, 3 = D.
