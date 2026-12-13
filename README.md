# Insure Right

A two-screen, single-player booth game. The server holds the active game, scoring and prize selection. A phone reconnects using a token in its browser's local storage. Keep the Node process running during the event; restarting it clears the current game. There is one active game per server.

## Deploy from GitHub to Vercel

1. Import this repository as a Vercel project. Use the repository root and the Other framework preset. The checked-in configuration runs `npm run build`, publishes `dist/`, and deploys the two Node functions under `api/`.
2. Connect an Upstash Redis database to the project. Set **UPSTASH_REDIS_REST_URL** and **UPSTASH_REDIS_REST_TOKEN** to its REST endpoint and write token. The integration names **KV_REST_API_URL** and **KV_REST_API_TOKEN** also work. Keep these in Vercel environment settings.
3. Set **OPERATOR_PIN** to a private staff PIN for hosted resets. Optionally set **GAME_KEY** to a unique identifier if multiple booths or projects share the database. Default preview keys are isolated from production. Leave **PUBLIC_URL** unset to generate the QR for the deployment being visited.
4. Deploy or redeploy after setting variables. Open the production domain at **/display**, enable fullscreen, and scan the QR from a separate phone. Both devices need internet access. Check that the timer agrees, a drop plays through the display speakers, and a timeout deals the next round.

Hosted sessions use atomic Redis updates. Both browsers poll the same game endpoint. Each question allows 30 seconds. Correct and incorrect results stay visible for 3.5 seconds; a timeout stays visible for 2.8 seconds. The next question starts automatically. The final prize stays visible until Finish.

## Run on a laptop

Install Node.js 20 or later, then open PowerShell in this folder:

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

The local operator reset on the venue screen asks for confirmation and abandons the current game. The reset control is intended for a trusted booth network; there is no authentication or admin access control. A winner's revealed prize remains visible until Finish or reset, and survives browser refresh/reconnection while the server is running. The game is a fictional educational demonstration, not policy advice.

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

For question seven, save `assets/questions/question-seven.svg`, copy the new object, give it the unique ID `question-seven`, update its image path, description, question, policy and four options, and insert it after question six with a comma between the objects. Six questions still use the five-question demo; seven or more automatically enable seven unique questions. A game ends immediately at 100 points. Questions and card corners are shuffled each session.

## Test

The active phone receives the current round’s excluded card ID so it can show green or red on release. A player with browser developer tools could inspect that ID. The server checks every drop against its own question bank and deadline. Three distinct covered cards earn 20 points. An excluded card empties the shield and ends that round with zero points. Earlier rounds keep their points.

Run `npm test` for the automated two-browser game checks. The tests use installed Chrome, start temporary local servers, and create and remove a temporary seven-question bank. Check the QR, touch interactions, screen readability, Wi-Fi, firewall and projector with the actual phone and venue hardware before the event.

## Full-screen event setup

On Windows, install dependencies once with `npm install`, then double-click **Start Venue.cmd**. It opens the venue screen in Edge kiosk mode and starts the game server if needed. Close the kiosk with Alt+F4. For a standard browser tab, run `npm start`, open /display and click **Full screen** once on the laptop. A remote phone cannot grant fullscreen permission to a laptop browser.

The five generated incident images are local JPG files in `assets/questions/`. The twenty card faces are arranged left to right, top to bottom in `assets/brand/illustrated-deck.jpg`. An option's optional `art` value selects a tile from 0 through 19. The game uses a policy seal for additional items without artwork. The event logo, title art and both font families are bundled locally.


The player board uses separate portrait and landscape tabletop artwork and a locally bundled glass shield. Music starts after the first interaction on the phone. Sound defaults on. If browser autoplay is blocked, click Full screen or the sound control once on the venue display. Phone pickups, drops, returns and scoring then produce venue cues. Each screen remembers its mute setting. Audio is synthesized locally and pauses when the page is hidden.

