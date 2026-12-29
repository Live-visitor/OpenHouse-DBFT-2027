# From Blocks to Riches: Mine, Swap & Spend

A Minecraft-style multiplayer blockchain simulation for the Blockchain SIG Open House. Runs in the browser on phones and laptops. Educational only: no real money or cryptocurrency is involved.

## Run it (do these in order)

1. Install Node.js 18 or newer on the host laptop.
2. Open a terminal in this folder.
3. Run `npm install` (needs internet once).
4. Run `npm start`.
5. The terminal prints a `Network:` URL, for example `http://192.168.1.20:3000`. Visitors open that URL.
6. Put the host laptop and all visitor devices on the same Wi-Fi. Use a phone hotspot or your own router if the venue Wi-Fi blocks device-to-device traffic (client isolation).
7. Open `http://localhost:3000/board` on the projector laptop. It shows the live leaderboard, news feed and a QR code visitors scan to join.
8. Open `http://localhost:3000/admin` on your phone or laptop to announce messages, trigger market events or reset the game. Default admin key is `blockchain`. Change it with `ADMIN_KEY=yourkey npm start`.

If the QR code shows the wrong address, start with `PUBLIC_URL=http://YOUR_IP:3000 npm start`.

## The six zones

| Zone | What it does |
|---|---|
| A Spawn Hub | Tutorial NPC, live leaderboard, 100 CUBES start balance |
| B Mining Zone | Three areas (Easy, Medium, Hard). Hold click on blocks to earn **BlockCoin**. Blocks regrow. Mining leaderboard |
| C Blockchain Exchange | Swap BlockCoin for other coins (sand, coal, iron, gold, diamond) at live prices, or **take BlockCoin out as CUBES** (1 BlockCoin = 1 CUBES minus the 2% fee). Supply and demand, history, market news |
| D Investment Centre | Four assets, smart contract rules, profit and loss dashboard, withdrawals |
| E P2P Transfer Centre | Search a username, send CUBES, confirm, receipt with unique TX ID, public ledger |
| F NFT Gallery | Limited editions, player marketplace, collections, top collectors, mining perks, and the Mint Press terminal where players design their keepsake NFT (5 CUBES) |

## How the blockchain works in the game

- Every economy event (mining reward, trade, investment, transfer, NFT sale) becomes a transaction with a unique ID.
- Every 10 seconds pending transactions are sealed into a block. A random online player is the validator, finds a hash starting with `000` (proof of work), and earns 2 CUBES.
- Each block stores the previous block's hash. The Public ledger tab in Zone E shows the chain.

## Info guide (required once)
- Right after spawning, every new player gets the 8-step info guide in large text. X and Esc are blocked until they reach the last step and press START PLAYING.
- It is remembered per username on that browser (localStorage key `bt_guided_<name>`), so reloading does not repeat it. The ? button and the hub NPC replay it any time.
- To force it again on a shared laptop, clear site data or use a new username.

## The quest and the keepsake coin

- **Economy loop**: mine BlockCoin (Zone B) -> swap it for other coins or take it out as CUBES (Zone C) -> spend CUBES on an NFT keepsake (Zone F), an investment (Zone D) or a P2P transfer (Zone E). Players still start with 100 CUBES, so the spend step can be done early.
- **Quest**: 3 stations, each earned on the server the first time the player does the real action: **Mining** (mine 1 block), **Exchange** (any swap, or take BlockCoin out as CUBES) and **Spend** (ANY ONE of: Mint Press keepsake, an investment, or a P2P transfer). The QUEST button (top right) shows progress anywhere. When all 3 are done it shows a QUEST COMPLETE card with the player's full name. They show that screen to a Blockchain SIG member for the official certificate. There is no certificate picture or download in the game.
- **Registration database**: the start screen asks for full name (as on the certificate) only. No email or phone number is collected or stored. A username is generated from the first name plus 2 digits. Records, with live station status and which spend route was used, are stored in `DATA_DIR/registrations.json`. In `/admin` there is a table and a **Download CSV** button. Resetting the game keeps registrations.
- The **Mint Press** terminal in Zone F opens a full-page **keepsake screen**: colour theme, design style, FinTech elements, an optional **name on the token** (16 characters), tagline, hashtag, interests and a live 3D coin. The first Generate costs 5 CUBES (a ledger transaction, needs a balance of 5); redesigns are free.
- **Coin front**: the NYP | School of Information Technology logo (`public/nyp-logo.png`, transparent with a white outline), OPEN HOUSE, then **Diploma in Business & Financial Technology (C35)** fitted inside the coin. The back shows the token name, tagline, hashtag and interests.
- **Download**: one button named **Download** (in the Mint Press and on the phone page) saves the front as a portrait picture (PNG, 1080x1350). The username never appears on it.
- The QR code opens `/s/<code>`: a phone page with the spinning 3D coin, the picture and the Download button. The QR uses PUBLIC_URL, or the laptop's LAN address if not set. Phones must reach that address, so set PUBLIC_URL when hosting online.
- Edit options, presets, the default hashtag (`DEFAULT_TAG`), the diploma wording and the stations in `public/art.js`. The tagline, hashtag and token name are limited to letters, numbers and basic punctuation.
- To use a different logo, replace `public/nyp-logo.png` (transparent PNG, under 400 KB) and restart.

## Leaderboards

- Richest: net worth = CUBES balance + BlockCoin (1:1) + other coins at current market price + investments at current value + NFTs at last sale price. Ties go to whoever joined first.
- Top miners: BlockCoin earned from mining only.
- Your rank is always shown: in the HUD, in the leaderboard panel (your row is added under the top 10), and on the hub board footer.
- The boards refresh within about a second of any transaction, and every 3 seconds otherwise.
- Validator rewards only happen when a block is sealed for real activity, so idle players cannot farm free CUBES.

## Tuning the game

Edit the `CONFIG`, `RES`, `ASSETS` and `NFT_ITEMS` tables at the top of `server.js`. Key knobs:

- `ROUND_MS` (default 60000): investment payout round length. Shorter rounds make a 10 to 15 minute session feel faster.
- Mining times and regrow times in `RES` (`hit` and `regen`, in seconds).
- `START_BALANCE`, `SPREAD`, `EARLY_PENALTY`, NFT `supply` and `price`.

Environment variables: `PORT`, `ADMIN_KEY`, `PUBLIC_URL`, `DATA_DIR`.

## Saving and resetting

Game state saves to `data/state.json` every few seconds, so a server restart keeps players, balances and NFTs. To start fresh, use the Admin page reset button, or stop the server and delete the `data` folder.

## Controls

- Computer: click the game, WASD move, Shift run, Space jump, hold left click to mine, E talk, M map, L leaderboard, Esc closes menus.
- Phone: left thumb moves, right thumb looks, hold MINE to mine, JUMP to climb, USE appears near NPCs. The MAP button fast-travels between zones.

## Files

- `server.js`: authoritative economy, market, ledger, NFTs, multiplayer, persistence
- `public/index.html`, `public/style.css`, `public/game.js`: the game client (Three.js is served from `node_modules`, no internet needed at the event)
- `public/board.html`: projector leaderboard with QR code
- `public/admin.html`: organiser controls
- `test.js`: automated test of every economy flow (`npm test`)
