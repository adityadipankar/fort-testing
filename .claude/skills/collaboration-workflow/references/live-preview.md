# Live preview

The owner gives better feedback on something moving than on a description. Let them try
the branch on their own computer while it is being built.

## Set up

1. Make a separate git worktree for the preview, so their own checkout isn't touched.
2. A small loop fetches the branch every few seconds and fast-forwards. The dev server
   then reloads the changed files.
3. Give each preview its own host, such as `http://plans.localhost:5311`. Cookies ignore
   the port, so two previews on plain `localhost` sign each other out.
4. Use a local database kept in a file, with sample data. Never production's.
5. Sign in with a test account and open the exact page, so the owner lands on the thing
   to try.
6. Tell them how to stop it, and remove it when the work is merged.

## During a session

- Push small commits, and say in one sentence what to look at now.
- Don't reload the page or move their tab while they are using it.
- Write down each piece of feedback at once, in their words, with the time.
- "I like it" about one thing isn't approval of the rest.
- Keep a list of what they asked for and what you chose yourself.
- Finish with **one** pull request for the session.

If a dependency or the database schema changed, the loop must install or migrate too, or
the preview breaks in a way that looks like a bug.
