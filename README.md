# Insure Right

A two-screen, single-player booth game. A phone reconnects using a token in its browser's local storage. The server keeps the game state and results across browser sessions.

## Choosing questions

Open **/questions** on the event deployment. Anyone with the link can edit wording and change the shared selection. All 30 scenarios start selected. Expand a scenario to see the question, policy and four cards. Search and filters change the view only. **Select all** and **Clear optional** apply to the entire bank.

Maya’s break-in always opens the game, even for a list saved before the change. Choose at least six more questions and press **Save selection**. Each new player draws six different questions after Maya. Games already in progress keep their original questions and scores.

Choose **Edit** to change a title, scenario, question, policy or card name. Keep the meaning consistent with the card pictures, correct answers and explanations, which stay fixed. **Save question** publishes just that question for future games. It leaves unsaved checkbox changes alone. To revert an edited question, choose **Restore original wording**, then **Save question**.

Edits and selections persist together in the existing Redis database on Vercel or in SQLite for a local venue. If another editor saves first, copy any draft wording you want to keep and reload to see the latest changes.

The [scenario review and answer key](Insure-Right-Scenarios-Final.docx) contains the original wording in the order on **/questions**. Six scenarios are marked Moderate. The A–D labels refer to the review layout. Players see the same cards in shuffled order.

## Event results

Open **/results** on the same deployment as the event. Anyone with the link can read player names, scores and start times. The page opens on today in India time. Pick another date or use **Winners only** to see just the perfect scores. Results refresh every 30 seconds while visible. Select **Refresh** for an immediate update.

Each game gets a separate record when the player presses **Let’s play**. A tutorial alone does not count. The day is fixed at the start of play in Asia/Kolkata. Repeated names remain separate. Scores update at each round settlement, including timeouts. Resetting early leaves an incomplete entry with the points already awarded. Only a completed perfect score earns **Winner**. If both screens close, the next game or results request processes elapsed timers.

On Vercel, the game and results API share the same configured Redis store. Results use a daily hash under the game key with no application expiry. Keep the same database and GAME_KEY across production deployments. Changing either selects a different history. No separate server is needed. Games completed before this feature cannot be recovered.

## Deploy from GitHub to Vercel

1. Import this repository as a Vercel project. Use the repository root and the Other framework preset. The checked-in configuration runs `npm run build`, publishes `dist/`, and deploys the Node functions under `api/`.
2. Connect an Upstash Redis database to the project. Set **UPSTASH_REDIS_REST_URL** and **UPSTASH_REDIS_REST_TOKEN** to its REST endpoint and write token. The integration names **KV_REST_API_URL** and **KV_REST_API_TOKEN** also work. Keep these in Vercel environment settings.
3. Set **OPERATOR_PIN** to a private staff PIN for hosted resets. Optionally set **GAME_KEY** to a unique identifier if multiple booths or projects share the database. Default preview keys are isolated from production. Leave **PUBLIC_URL** unset to generate the QR for the deployment being visited.
4. Deploy or redeploy after setting variables. Open the production domain at **/display**, enable fullscreen, and scan the QR from a separate phone. Both devices need internet access. Check that the timer agrees, a drop plays through the display speakers, and a timeout deals the next round.

Hosted sessions use atomic Redis updates. Both browsers poll the same game endpoint. The seven rounds allow 60, 50, 45, 40, 35, 30 and 25 seconds. After Maya, the game chooses another easy scenario if available. Each round ends with three distinct picks or a timeout. The result stays visible for 3.5 seconds after three picks and 2.8 seconds after a timeout. The next question starts automatically. The player can also advance from the result screen.

The instructions screen releases the booth two minutes after joining if the player has not started. Once play begins, only the round and result timers apply. If a join response is lost, keep the same phone tab open so it can recover the session on its next successful poll.

## Run on a laptop

Use Node.js 22.13 or later for local play. The local server saves to `data/venue.sqlite` on this machine. That database is excluded from Git and is independent of the Vercel event. Open PowerShell in this folder and run

```powershell
npm install
npm start
```

Open **http://localhost:3000/display** on the laptop and put it full-screen on the venue display. The terminal prints the phone URL and the QR points to that URL. Keep the laptop and phone on the same Wi-Fi and allow incoming connections to Node.js on the laptop's firewall if prompted. Scan the QR with the phone, or type the printed `http://<laptop-IP>:3000/play` address. Some venue networks isolate devices; use a network that permits devices to communicate.

If the automatically chosen address is wrong (for example, a VPN or multiple network adapters), set it explicitly before starting:

```powershell
$env:PUBLIC_URL = 'http://192.168.1.25:3000'
npm start
```

Use the laptop's actual Wi-Fi IPv4 address in place of the example. For a hosted deployment, set `PUBLIC_URL` to its public HTTPS origin. Set `PORT` if needed. The QR encodes `PUBLIC_URL/play`. To change an environment variable, stop and restart the server.

During play, the operator can reset the game from the venue screen after confirmation. The final score or gift hamper appears for six seconds, followed by a 60-second answer review. Open any question for individual explanations. Skip review returns both screens home early. Refreshing either screen keeps the original deadline. The display returns to the QR code and the phone returns to the name entry form. The game is a fictional educational demonstration.

## Edit the questions

Edit `data/questions.json` in a text editor and place artwork in `assets/questions/`. Every entry needs a unique `id`, an image path beginning `/assets/questions/`, `imageDescription`, `question`, `policy`, and four `options`. Each option needs a distinct `label`, a Boolean `covered`, and a one-sentence `explanation`. Exactly three options must be true and one false. Image paths must exist locally. Invalid entries stop startup and identify the question ID; the server also checks the file when a player joins or an operator resets.

To add question six:

1. Save its illustration as `assets/questions/question-six.svg` (PNG or JPG also work).
2. Add a comma after the fifth object in `data/questions.json`, then insert an object like the example below before the closing `]`. Change its scenario and items to match its image.
3. Save the file and restart the server, or reset the booth screen before the next game.

```json
{
  "id": "question-six",
  "image": "/assets/questions/question-six.svg",
  "imageDescription": "A description of the illustrated incident.",
  "question": "Which three items are covered?",
  "policy": "Damage to the owner's three listed parcels only.",
  "options": [
    {"label": "Owner's parcel A", "covered": true, "explanation": "Parcel A is owned and listed."},
    {"label": "Owner's parcel B", "covered": true, "explanation": "Parcel B is owned and listed."},
    {"label": "Owner's parcel C", "covered": true, "explanation": "Parcel C is owned and listed."},
    {"label": "Visitor's bag", "covered": false, "explanation": "The visitor's bag is not an owner's listed parcel."}
  ]
}
```

For question seven, save `assets/questions/question-seven.svg`, copy the new object, give it the unique ID `question-seven`, update its image path, description, question, policy and four options, and insert it after question six with a comma between the objects. Six questions still use the five-question demo; seven or more automatically enable seven unique questions. A 100% overall score wins the gift hamper. Questions and card corners are shuffled each session.

## Test

The active phone receives the current round’s excluded card ID so it can show green or red on release. A player with browser developer tools could inspect that ID. The server checks every drop against its own question bank and deadline. A wrong card uses one pick and flashes red. Correct cards stay in the shield. Zero, one, two and three correct cards earn 0, 3, 6 and 10 points respectively, including when time runs out. The shield shows the current coverage rounded to 0%, 33%, 67% or 100%. A full shield triggers the 10-point popup. The scoreboard shows total points as a percentage of 70 across seven rounds.

Run `npm test` for the automated two-browser game checks. The tests use installed Chrome, start temporary local servers, and create and remove a temporary seven-question bank. Check the QR, touch interactions, screen readability, Wi-Fi, firewall and projector with the actual phone and venue hardware before the event.

## Full-screen event setup

On Windows, install dependencies once with `npm install`, then double-click **Start Venue.cmd**. It opens the venue screen in Edge kiosk mode and starts the game server if needed. Close the kiosk with Alt+F4. For a standard browser tab, run `npm start`, open /display and click **Full screen** once on the laptop. A remote phone cannot grant fullscreen permission to a laptop browser.

The 30 incident images and 116 individual card illustrations are local JPG files in `assets/questions/`. The delivery round uses the four bottom tiles of `assets/brand/illustrated-deck.jpg`, numbered 16 through 19. The event logo, title art and both font families are bundled locally.


The player board uses separate portrait and landscape tabletop artwork and a locally bundled glass shield.

### Event audio

Sound defaults on. If the browser blocks autoplay, click **Full screen** or the sound control once on the venue display. Each screen remembers its own mute setting. For venue speakers only, leave the display sound on and mute the phone. Phone pickups, drops, returns and scoring still produce venue cues. Audio pauses when the page is hidden.

The orchestral theme plays on the home, tutorial, final and review screens. Each game shuffles six dramatic tracks independently of the questions. The seventh round reprises the first track. Both screens use the same round deadline to resume music after reconnecting. The music softens for the last ten seconds and stops for the answer reveal.

All seven original instrumentals ship in `assets/music/`. They use instrument samples from [Versilian Studios Chamber Orchestra 2 Community Edition](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) (CC0). The game synthesizes the clock, card sounds and victory fanfare locally.

