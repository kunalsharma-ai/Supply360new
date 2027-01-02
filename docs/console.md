# The Console Admin

`/console` is for the team that runs Samp360 DIY. It stands above the workspaces, with accounts of its own: a workspace
account does not work there, and a Console account does not work in a workspace.

**It is off until you switch it on.** Then its addresses answer as if they did not exist. Switching it on changes nothing
for existing workspaces: one without a plan has every feature and no limit.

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

To switch it off again, empty `S360_CONSOLE_DB_PASSWORD` and restart the API. Plans and limits that were set stay in force.

## What is in it

| Page           | What it does                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| Overview       | Counts from the database, what waits for you, the last changes                                          |
| Workspaces     | Every client organisation: create, rename, suspend, reinstate, plan, limit, exceptions, people, history |
| People         | Everybody in every workspace: disable, enable, make a password link                                     |
| Plans          | Name, price, trial, limit of people, features                                                           |
| Features       | One switch for each feature, for everybody at once                                                      |
| Tickets        | Questions of workspace admins (they write under Help, Samp360 DIY team), with notes only the team sees  |
| Enquiries      | Messages from the public website                                                                        |
| Console admins | Who may come in, and with which role                                                                    |
| Mail           | The mail server of Samp360 DIY itself, and which mails go out by themselves                             |
| Settings       | Default plan, warnings, support address and hours, sign-in rules, what a free trial includes            |
| Log            | Every change, with who made it and why. Changes to a workspace also stand in the log of that workspace  |

Roles: primary admin, admin, support and viewer. Each page says what a role may not do by leaving the button out, and the
API checks it again. There is always at least one primary admin.

## Good to know

- **Prices are records.** Samp360 DIY takes no payments.
- **The end of a subscription stops nothing.** It is shown, and you decide whether to suspend.
- **The limit of people** counts when somebody is added, approved or enabled. Nobody is removed when a limit gets lower.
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

## Free trials from the website

A visitor of the Sampledge website who confirmed their address gets a workspace, without anybody here doing something. What
it includes stands under **Settings**, **Free trial**, and is the same record in the Master Console: plan, days, people and
features. Trials start once they are switched on in the Master Console, and only while the mail server and the invitation
are on, because the invitation is the way in. An address that has an account already gets no second workspace. A change
counts for later trials; a running one is changed on the page of its workspace. **The end of a trial stops nothing**, like
the end of any subscription: suspend the workspace if it should stop.

## For developers

Server: `apps/api/src/console` and `apps/api/src/master` (`commands.ts` holds every change the Master Console can make). Screens: `apps/web/src/app/console`. Tests:
`apps/api/test/console.test.ts`, and in the browser `pnpm --filter @s360/web e2e:console` on a throwaway database.
Guard a part of the app with `@NeedsFeature` and add it to `packages/contracts/src/features.ts`.
