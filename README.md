# shizzlers.au

Home page + accounts (sign in / create account). Plain HTML/CSS/JS front end, small Node server.
**No `npm install` needed**: the server has zero dependencies (built-in Node http, SQLite and crypto).

```
index.html, signin.html, 404.html     pages
css/  js/  assets/                    front end (js/auth.js = account button, js/transition.js = page transitions; both shared by all pages)
server/index.js                       web server + /api (sign in, sign up, sign out, /api/me)
server/auth.js, db.js                 passwords, sessions, Google check, SQLite
server/cli.js                         invite codes / admins
server/test.js                        automated tests (npm test)
deploy/, nginx.conf                   Oracle VM setup
.env.example                          settings (copy to .env)
data/                                 the database (created automatically, git-ignored)
```

## Run it locally

Needs **Node 22.13 or newer** (Windows: `winget install OpenJS.NodeJS.LTS`, then reopen the terminal).

```bash
npm start            # http://localhost:3000
```

In dev mode it creates the invite code **`dev`**. Open the site, click **Sign in → Create account**.
The **first account you create becomes the admin**.

```bash
npm run invite 5 "for the crew"   # new invite code, 5 uses
npm run users                     # list accounts
npm run admin you@email.com       # make someone admin
npm test                          # 60+ checks of the whole sign-in flow
```

## How accounts work

- **The whole site needs an account.** Signed-out visitors are redirected to `/signin` for every URL (including ones that don't exist), then sent back to where they were headed. Only `/signin` and the css/js/assets it uses are public. To open a page to the public later, add it to `isPublic` in `server/index.js`.

- Sign in with email + password, or Google. Create account needs an invite code and accepting the terms.
- Passwords are stored hashed (scrypt). Sessions are a random token in an HttpOnly cookie (30 days, renewed whenever you use the site), stored hashed in the database. That's the "auto sign-in".
- `GET /api/me` says who's signed in; pages (and later games, VPN, chat) use it. In JS: `Shizzlers.me().then(user => ...)`.
- Rate limits on sign-in and sign-up, and a stricter one on wrong invite codes.
- Terms: bump `terms.version` in `js/signin.js` when you change them. The server stores which version each person accepted.
- Google: set `GOOGLE_CLIENT_ID` in `.env` (Google Cloud Console → OAuth client → Web application → add your site as an authorised JavaScript origin: `http://localhost:3000` for testing, `https://shizzlers.au` for live). The server checks Google's signature itself.

## Page transitions

Every page loads `js/transition.js`. Clicking an internal link zooms/blurs the page out from the click point and the next page zooms in (reversed when going back home). It plays for every destination, 404 included. New pages just need `<script src="/js/transition.js"></script>` as the first thing in `<head>`. From JS: `Shizzlers.go('/path')`.

## Put it on GitHub

```powershell
git init -b main
git add .
git commit -m "Accounts, sign-in gate, page transitions"
git remote add origin https://github.com/YOURUSERNAME/shizzlers.au.git
git push -u origin main
```
The repo is public: `.env` and `data/` are git-ignored, so no passwords or user data go up. Keep it that way.

## Deploy on Oracle (Ubuntu VM)

```bash
sudo apt update && sudo apt install -y nginx git
# Node 22+:  https://github.com/nodesource/distributions  (or: sudo snap install node --classic --channel=22)
sudo git clone https://github.com/YOURUSERNAME/shizzlers.au.git /var/www/shizzlers.au
sudo chown -R ubuntu:ubuntu /var/www/shizzlers.au
cd /var/www/shizzlers.au && cp .env.example .env && nano .env
```
In `.env` set: `NODE_ENV=production`, `TRUST_PROXY=1`, `COOKIE_DOMAIN=.shizzlers.au`, and `GOOGLE_CLIENT_ID` if you use Google.

```bash
sudo cp deploy/shizzlers.service /etc/systemd/system/
sudo systemctl enable --now shizzlers
sudo cp nginx.conf /etc/nginx/conf.d/shizzlers.conf && sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d shizzlers.au -d www.shizzlers.au      # HTTPS (required: cookies are Secure in production)
npm run invite 1 "me"                                          # then sign up; first account = admin
```

Also: open TCP 80/443 in the Oracle security list **and** in the VM's iptables (Oracle's Ubuntu images block them):
```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```
DNS: `A` records for `shizzlers.au` and `www` → the VM's public IP.
Update later: `cd /var/www/shizzlers.au && git pull && sudo systemctl restart shizzlers`.
**Back up `data/shizzlers.db`**: that's every account.

## Not built yet

Tiles link to `/games`, `/vpn`, `/chat`, `/cloud`, `/email`. Those pages show the 404 (with the transition) for now. The email-address claim box on the home page needs its own backend (`EMAIL.api` in `js/main.js`).
