# Seats and limits

## Plan matrix

Write it as data: price by month and by year, editor limit, project limit, monthly
allowances, and a true or false for each paid feature. Give each feature a name and a
short "what it lets you do". The upgrade message, pricing page and settings all use it.

Example shape, not a recommendation:

| | Free | Pro | Team |
| --- | --- | --- | --- |
| Editors | 1 | as paid | as paid |
| Active projects | a few | unlimited | unlimited |
| Documents sent to clients | a few each month | unlimited | unlimited |
| Your mark on documents | yes | no | no |
| Integrations and API | no | yes | yes |
| Fine-grained rights, audit log | no | no | yes |

## Seats

- Two basic kinds: **editor** (paid) and **viewer** (free).
- Larger teams want kinds by job, such as design, finance or field. Each is a set of
  "edit", "view" or "hidden" for each area. Any "edit" makes it a paid seat.
- What someone may do is the **lower** of their seat's rights and their role on the file.
- Owners and admins always have an editor seat.
- A viewer can ask for a seat. An admin approves, sees the new cost first, and the
  person is told.
- Check on the server for every write. Hidden areas must be missing from the API's
  answers as well, exports and search included.

## Limits

- The API answers `402` with a message, the limit's name and whether upgrading helps.
- Months start at midnight UTC on the first. Say so, since it isn't midnight for them.
- When a feature is lost on downgrade, keep its data and freeze it: still readable, no
  longer editable, and back in full after upgrading.
- In a trial, turn on the features. Hold back those that would leave a mess when it ends.
- Leave trials out of revenue figures.
