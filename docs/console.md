# The Console Admin

`/console` is for the team that runs Samp360 DIY. It stands above the workspaces, with accounts of its own: a workspace
account does not work there, and a Console account does not work in a workspace.

**It is off until you switch it on.** Then its addresses answer as if they did not exist. Switching it on changes
nothing for existing workspaces.

## Switch it on

1. Put a long random password in `.env` as `S360_CONSOLE_DB_PASSWORD`, letters and digits only (`openssl rand -hex 32`).
   With Docker Compose that is all. Without it, set `CONSOLE_DATABASE_URL` as well, as `.env.example` shows.
2. Start the stack. The `migrate` job makes the database role `s360_console_api`, the API then uses it for the Console
   only. The role of the app itself gets no new rights.
3. Register the primary admin. The command asks for a password:

   ```
   docker compose -f deploy/docker-compose.prod.yml exec -it api \
     node dist/scripts/console-admin.js --email you@example.com --name "Your Name"
   ```

   In development: `pnpm --filter @s360/api console:admin --email … --name …`. The same command with `--reset-code`
   helps a primary admin who lost their phone.

4. Open `/console` at the address of the app, and set up the authenticator app it asks for.
5. Under **Mail**, enter the mail server and send a test. Until then no mail goes out, and links are handed over by hand.

To switch it off again, empty `S360_CONSOLE_DB_PASSWORD` and restart the API. What was set up is kept.

## Free, with a price for each project

Samp360 DIY is a free platform: no subscription, trial, end date or limit. Anybody can have an account.

1. A client describes a project under **Projects**, **Prices**, and asks what it costs.
2. The team sees it under **Prices** here, or in the Master Console, and sends a price. The app never works one out.
3. An admin of the workspace confirms the launch or declines. Confirming names the price on the screen, so nobody confirms
   one that has just changed. A price with a last day cannot be confirmed after it.
4. The team launches the project and marks it as launched.

Everybody concerned gets a notification, and a mail once the mail server is set up. Mails to the team go to the support
address in the settings. Samp360 DIY takes no payments.

## Subscriptions, switched off

Should Samp360 DIY be sold with plans one day, everything is there: plans, free trials, limits of people and features for
each workspace. **Settings**, **Subscriptions**, or "Switch subscriptions on" under Plans and prices in the Master Console,
turns it on. They are one and the same switch.

- **Off**, as it starts: plans can be prepared, but they count for nobody, and no page of a workspace and no website
  shows a plan or a price.
- **On**: the plans count for the workspaces that have one. The website of Samp360 DIY and the Sampledge website show the
  public ones with the prices set here, within a few minutes. A workspace without a plan still has everything.
- **The end of a subscription or trial stops nothing.** It is shown, and you decide whether to suspend.
- Switching it off again deletes nothing.

## One Sampledge account

With the connection under **Client sign-in**, one Sampledge account opens every Samp application. Signing in at the address
of Samp360 DIY and coming from the Sampledge website both work, and existing accounts and passwords stay as they are.

- **At sign-in** the e-mail address and password are enough. Whoever has several workspaces with them chooses one.
- **Somebody new** registers once on the Sampledge website and gets a workspace here. Their Sampledge account opens it, so no
  password has to be chosen. Put the address of that form under **Settings**, **New accounts**, and the sign-in page links
  to it.
- **Somebody with an account here** links it once: with its password, with a link from a mail, or under **Your account**.
  The same address alone is never enough, unless the address was confirmed before. The link can be undone there.
- Two-step sign-in follows in every case.
- Signing out also signs out at the identity server, and the other way round. Somebody suspended in the Master Console is
  signed out here at once.
- Console accounts are never linked, listed or opened this way.

On the identity server, register the redirect address that the page shows, the address of the app with `/login` as address
after signing out, and `https://<address of the app>/api/v1/auth/oidc/backchannel-logout` for its own sign-out calls.

## What is in it

| Page           | What it does                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| Overview       | Counts from the database, what waits for you, the last changes                                         |
| Workspaces     | Every client organisation: create, rename, suspend, reinstate, people, history                         |
| People         | Everybody in every workspace: disable, enable, make a password link                                    |
| Prices         | Projects that clients want a price for: send one, offer none, mark as launched                         |
| Plans          | Prepared for later: name, price, trial, limit, features, what the websites say, order                  |
| Features       | One switch for each feature, for everybody at once                                                     |
| Tickets        | Questions of workspace admins (they write under Help, Samp360 DIY team), with notes only the team sees |
| Enquiries      | Messages from the public website                                                                       |
| Console admins | Who may come in, and with which role                                                                   |
| Mail           | The mail server of Samp360 DIY itself, and which mails go out by themselves                            |
| Client sign-in | The connection to the server with the Sampledge accounts                                               |
| Settings       | Registration form, subscriptions, support address and hours, sign-in rules, what a free trial includes |
| Log            | Every change, with who made it and why. Changes to a workspace also stand in the log of that workspace |

Roles: primary admin, admin, support and viewer. Each page says what a role may not do by leaving the button out, and the
API checks it again. There is always at least one primary admin.

## Good to know

- **The limit of people**, with subscriptions on, counts when somebody is added, approved or enabled. Nobody is removed when a limit gets lower.
- **A feature that is off** disappears from the app and its API refuses. What is saved stays. Work that runs by itself in
  the background, such as sample requests already under way, goes on.
- **Suspending** signs everybody out and stops sending. Nothing is deleted.
- **The invitation** goes once to the first admin of a workspace that is created here or in the Master Console, never to
  an existing one. The mail holds a link that works once, for 72 hours. Mail that fails is tried again for about two and a
  half hours. Workspaces made with the server command `tenant:create` get a typed password and no invitation, as before.
- Mail servers that workspaces set up for their own alerts are separate and stay as they are.

## The Master Samp Console

Every section of this Console can be seen and changed in the Master Samp Console, and its admins open this Console already
signed in. Before a change is made, it shows what would change; the rules are the ones of this Console.

1. There, register an application with the key `samp360-diy`, the API address `https://<address of the app>/api/v1` and the
   Console Admin address `https://<address of the app>/console`. The environment must equal `NODE_ENV` here.
2. Copy the line it shows into `MASTER_CONSOLE_KEYS` and restart the API. While a key is replaced, two stand there with a
   comma between them.
3. Test the connection and approve what it may do. Seeing and changing are separate permissions for each section.
4. For one sign-in, a Master Owner links each of their admins to one account under **Console admins**. "Open Samp360 DIY
   console" then opens it as that account, with its role and no more. The way in works once, for a minute.

Every request is signed and counts once. What the Master Console does stands in the log as "Master Console: name".
Password links go to the person by mail and never appear in the Master Console, so those need a working mail server.
To cut the connection, empty `MASTER_CONSOLE_KEYS` and restart the API.

## New accounts from the website

A visitor of the Sampledge website who confirmed their address gets a workspace, without anybody here doing something. It is
free and has no end. This starts once it is switched on in the Master Console, and only while the mail server and the
invitation are on, because the invitation is the way in. An address that has an account already gets no second workspace.

With subscriptions on, the same visitor gets a free trial instead. What it includes stands under **Settings**, **Free trial**,
and is the same record in the Master Console: plan, days, people and features. A change counts for later trials.

## For developers

Server: `apps/api/src/console` and `apps/api/src/master` (`commands.ts` holds every change the Master Console can make). Screens: `apps/web/src/app/console`. Tests:
`apps/api/test/console.test.ts`, and in the browser `pnpm --filter @s360/web e2e:console` on a throwaway database.
Guard a part of the app with `@NeedsFeature` and add it to `packages/contracts/src/features.ts`.
