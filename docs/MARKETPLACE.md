# Publishing in the Home Assistant Marketplace

Home Assistant 2026.11 replaced HACS with the built-in **Marketplace**. A
dashboard background is category **plugin** (described as a dashboard plugin in
the Marketplace UI). HACS installs the same repository with category
**Frontend**.

This repository has been submitted: pull request
[`hacs/default#16166`](https://github.com/hacs/default/pull/16166) is open and
awaiting review/labels. It is **not in the public catalog yet**. The catalog is
the [`hacs/default`](https://github.com/hacs/default) repository and the
Marketplace reads the same list. A catalog entry is a pull request, reviewed by
the HACS team.

## What the reviewers check

| Check | Where it is satisfied here |
| --- | --- |
| Repository description | GitHub description (set with `gh repo edit --description`). |
| Topics | `home-assistant`, `hacs`, `lovelace`, `dashboard`, `plugin`, `animated-background`, `video-background`. |
| Issues enabled | Required by the catalog. |
| README with an image | `README.md` -> `docs/images/dashboard-preview.png`. |
| `hacs.json` with `name` | Root `hacs.json`; `filename` is `animated-background.js`. |
| Built frontend in the repository | `dist/animated-background.js` (Marketplace falls back to `dist/` when a release asset with that name is absent). |
| HACS validation passes with no `ignore` | `.github/workflows/validate.yml` job `hacs`, category `plugin`. |
| Licence | `LICENSE` (MIT); from 1.6.0 the plugin is an independent implementation with no upstream code - see `NOTICE.md`. |
| Full GitHub release | [`v1.4.7`](https://github.com/AndrewSpec/lovelace-animated-background/releases/tag/v1.4.7), published from the commit that passes CI. |

## Order of operations

1. Push the release commit to `main`.
2. Wait for the **Validate** workflow to finish. The `hacs` job validates the
   **latest release**; before the release exists it validates the previous one.
3. Publish a full GitHub release from that commit, for example:

   ```bash
   git tag -a v1.4.7 -m "v1.4.7"
   git push origin v1.4.7
   gh release create v1.4.7 --title "v1.4.7" \
     --notes-file CHANGELOG.md --verify-tag
   ```

4. Run the HACS job again (`workflow_dispatch`) if the push run happened before
   the release. Open the latest passing run in the
   [Validate workflow](https://github.com/AndrewSpec/lovelace-animated-background/actions/workflows/validate.yml)
   and copy its URL; the catalog PR template asks for it.
5. Open the catalog pull request (see below).

## Catalog pull request

The catalog lives in [`hacs/default`](https://github.com/hacs/default):

1. Fork `hacs/default` and create a branch from `master` (not from your fork's
   default branch, and do not work on `master` directly).
2. Add `AndrewSpec/lovelace-animated-background` to the **`plugin`** file, in
   alphabetical order. On 2026-12-11 it belongs between
   `andrelung/mealie-wishlist-card` and `andyblac/Orbit-Cards`. The file is a
   JSON list:

   ```json
   [
     "AndrewSpec/lovelace-animated-background",
     "..."
   ]
   ```

   Keep the list sorted; the review lint checks that.
3. Open the pull request from your personal account (not an organization), and
   fill in the template: checklist, link to the latest release, and the link to
   a HACS action run that passes **without `ignore`**.
4. Do not request reviews. New entries can take months to be reviewed.

While the PR is open, users can still add the repository from a link:

[![Open your Home Assistant instance and open this repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=AndrewSpec&repository=lovelace-animated-background&category=plugin)

The `marketplace_repository` link works in Home Assistant 2026.11+; the older
`hacs_repository` link redirects to HACS on older versions. Both accept
`owner`, `repository`, and `category=plugin`.

## Local pre-flight

```bash
node --test tests/animated-background.test.cjs
python3 -m unittest discover -s haos/tests -v
node --check dist/animated-background.js
bash -n install.sh haos/install.sh haos/update_videos.sh
shellcheck install.sh haos/install.sh haos/update_videos.sh
python3 -m json.tool hacs.json >/dev/null
```

The HACS action itself is a Docker action; the easiest local equivalent is to
run the workflow on GitHub (`workflow_dispatch`) and read the `hacs` job log.

## After the catalog entry is merged

- The Marketplace indexes the repository and offers **Install** directly.
- On install it copies only the frontend to
  `/config/www/community/lovelace-animated-background/` and adds the resource
  automatically.
- The local video pipeline (installer, `shell_command`, weekly automation) is
  intentionally outside the Marketplace package; the README links to
  `--no-js` installation for that part.
- Renaming or transferring the repository does not require a catalog PR; the
  HACS team updates the entry.
