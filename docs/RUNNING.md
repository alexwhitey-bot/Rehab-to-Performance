# Running Groundwork Performance on your computer

Everything here uses **fake data only**, on a private copy of the database
that lives on your computer. Nothing goes to the cloud and nothing costs money.

You'll type commands into a **terminal**:
- Mac: open **Terminal** (press ⌘ + Space, type "Terminal", press Enter).
- Windows: open **PowerShell** from the Start menu.

## One-time setup (about 20 minutes)

1. **Install Node.js** (runs the app's tools). Go to <https://nodejs.org>, download
   the **LTS** version, and run the installer with the default options.
2. **Install Docker Desktop** (runs the local database). Go to
   <https://www.docker.com/products/docker-desktop/>, install it, and open it.
   Leave it running in the background whenever you work on the app.
3. **Get the code.** In GitHub Desktop, or in the terminal:
   ```
   git clone https://github.com/alexwhitey-bot/Rehab-to-Performance.git
   cd Rehab-to-Performance
   ```
4. **Install the app's tools** (takes a few minutes the first time):
   ```
   npm install
   npm install --prefix app
   ```
5. **Install an authenticator app** on your phone if you don't have one
   (Google Authenticator, Microsoft Authenticator or 1Password all work).

## Each time you want to try the app

1. **Start the local database** (Docker Desktop must be open):
   ```
   npm run db:start
   ```
   The first time, this downloads a lot and can take 5–10 minutes. When it
   finishes it prints a list. Find the line **Publishable key** (or **anon key**)
   and copy the long value after it.
2. **Tell the app where the database is** (first time only). Copy the file
   `app/.env.example` to a new file named `app/.env`, open it, and paste the key
   after `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=`.
3. **Load the fake accounts** (after a fresh start or a reset):
   ```
   npm run seed:dev
   ```
4. **Open the app in your web browser:**
   ```
   npm run app:web
   ```
   A browser tab opens at <http://localhost:8081>. To try it on your phone
   instead, install **Expo Go** from the App Store or Google Play, run
   `npm start --prefix app`, and scan the QR code it shows.
5. When you're done, press **Ctrl + C** in the terminal, then:
   ```
   npm run db:stop
   ```

## What to try

The password for every fake account is `Practice-Only-2026`.

| Account | Who it is |
|---|---|
| head.at@lakeside.example | Admin and clinician at Lakeside High School |
| at@lakeside.example | Clinician at Lakeside High School |
| two.jobs@example.test | Clinician at both Lakeside and Riverside College |
| admin@riverside.example | Admin and clinician at Riverside College |

1. **Sign in** as `head.at@lakeside.example`. You'll be asked to set up two-step
   sign-in: scan the code with your authenticator app and type the 6-digit code.
2. **Fill in the questionnaire** (5 short pages). Try skipping a page: the home
   screen then reminds you to finish.
3. **Settings → Clinicians and seats**: invite a clinician. Lakeside has 3
   clinician seats, so a fourth clinician is refused.
4. **Sign out, sign in as `two.jobs@example.test`**. You'll pick an organization.
   Switch between Lakeside and Riverside from the home screen and check that
   nothing from one shows up in the other.
5. **Create your own workspace**: on the sign-in screen, create a new account.
   Emails from the local database (like the confirmation link) appear at
   <http://localhost:54324>, not in a real inbox.

## What to try: athletes, guardians and consent

If you ran the app before this update, run `npm run db:reset` and then
`npm run seed:dev` first, so your local database gets the new tables.

Use a **private/incognito window** for each athlete or guardian, so you stay
signed in as the clinician in your main window. Make up names and emails that
end in `@example.test`. Confirmation emails appear at <http://localhost:54324>.

1. **Add a teen.** As `at@lakeside.example`, open **Athletes → Add athlete**.
   Enter a made-up name, a date of birth that makes them 15, and an email.
   Press **Copy link**.
2. **Join as the teen.** Paste the link into a private window and create an
   account with that same email. Enter the name and date of birth, name a
   parent, and sign the agreement. The account says it's waiting for the parent.
3. **Send the parent's link.** Back as the clinician, the athlete shows
   **Send guardian link**. Open them, press **Create link**, and copy it.
4. **Join as the parent** in another private window. Enter the same details,
   read the consent, check the boxes and sign. Reload the teen's window: it
   now says "You're all set".
5. **Turn a choice off.** As the parent, open **Consent choices** and turn off
   "Sharing status with coaches". The clinician's page now shows "No".
6. **Try an adult** (no guardian step) and **a child under 13** (the link goes
   straight to the parent, and the child has no login).
7. **Try turning 18.** Open the database viewer at http://127.0.0.1:54323,
   choose **Table Editor**, then **athletes**, and change the teen's
   `date_of_birth` so they are 18 or older. The parent still sees the account. The teen is asked to take
   over and decides whether the parent keeps access. If the teen leaves that
   box unchecked, the parent's view ends right away.
8. **Try to break it.** Enter a wrong date of birth five times: the link locks,
   and the clinician sees **Check details**.

## Running the automated checks

These prove the organization wall holds: a person in one organization tries to
read, add, change and delete another organization's data and must be refused.
They must pass before any release.

With the local database running:
```
npm run test:db
```
Then the app's own checks:
```
npm run test:app
npm run typecheck:app
```
Each prints `fail 0` (or nothing, for the type check) when everything passes.
The same checks run automatically on GitHub for every change.

## Starting over

To wipe the local database back to empty (fake data only, so nothing is lost
that matters):
```
npm run db:reset
npm run seed:dev
```
