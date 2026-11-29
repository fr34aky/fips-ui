# The Nostr mirror

The repository is announced on Nostr (NIP-34, [ngit](https://ngit.dev)) by
the npub `…wha52w`, the same key as fips2go's, with the git data on the
grasp servers `relay.ngit.dev` and `gitnostr.com` and GitHub listed as a
third clone:

```
nostr://npub1yptpz34agws3z95dqxgvyhwnhkulav5vueryjpzrl32p57euwteqwha52w/relay.ngit.dev/fips-ui
```

It can be browsed at
[gitworkshop.dev](https://gitworkshop.dev/npub1yptpz34agws3z95dqxgvyhwnhkulav5vueryjpzrl32p57euwteqwha52w/relay.ngit.dev/fips-ui),
and cloned with `git clone` and that URL once `git-remote-nostr` is
installed (`cargo install ngit --locked`).

## Keeping it in step

GitHub stays where pull requests are merged and tags are made, so the mirror
moves only when someone moves it. After a merge to `main`, or a release (once
the release workflow's "Changelog and version" commit is on `main`, see
[Releasing](../CONTRIBUTING.md#releasing)):

```sh
ngit sync
```

Nostr state is the source of truth for ngit, and a plain `ngit sync` pushes
that state *to* the servers. What makes it run the other way here is
`nostr.trust-server-domains=github.com` in the clone's git config: a ref on
GitHub that is a clean fast-forward ahead is adopted into the Nostr state and
copied to the grasp servers. Without that setting, pass `--trust-server`.

Check: both name the same commit, and every server is in sync:

```sh
git ls-remote origin main
git ls-remote nostr  main
ngit sync --ref-name main      # "already in sync" for all three servers
```

A tag that is new on GitHub and does not come across can be pushed through
the mirror, which is a no-op on GitHub: `git fetch origin --tags && git push
nostr v<version>`.

- `git push nostr …` also pushes to GitHub, because GitHub is a listed clone.
  Push to `origin` as always and let `ngit sync` carry it over.
- Never pass `--force` to `ngit sync`: it deletes and force-updates refs on
  GitHub to match the Nostr state.
- The remote is named `nostr` and `origin` is GitHub. `ngit init` sets it up
  the other way round (`origin` = nostr, `github` = GitHub).

## On a new machine

The announcement already exists: do not run `ngit init` again. The key is
fips2go's publisher key (`~/.zsp-nsec`), saved in ngit as the signer profile
`fips2go`; where that profile does not exist yet, the first line is
`ngit account login --local --nsec-file ~/.zsp-nsec --profile fips2go`
instead.

```sh
ngit account login --local --profile fips2go fips2go
git remote add nostr nostr://npub1yptpz34agws3z95dqxgvyhwnhkulav5vueryjpzrl32p57euwteqwha52w/relay.ngit.dev/fips-ui
git config nostr.trust-server-domains github.com
ngit repo                      # health: ok, three servers
```

## Pull requests opened on Nostr

A contributor can open a pull request on ngit instead of GitHub. Review
happens there, and GitHub's CI does not see it.
[`scripts/mirror-ngit-prs.sh`](../scripts/mirror-ngit-prs.sh) brings the open ones to a
GitHub **fork**, one branch per pull request (`ngit/<name>-<8 hex of the
event id>`) at its latest revision, so the checks can run on them in a GitHub
pull request:

```sh
scripts/mirror-ngit-prs.sh -n <fork>         # what would be pushed
scripts/mirror-ngit-prs.sh <fork>            # push them
scripts/mirror-ngit-prs.sh --prune <fork>    # and delete the ones no longer open
```

`--prune` deletes only the fork's `ngit/…` branches whose pull request is no
longer open or a draft, and nothing when Nostr gives no open pull request at
all (a relay that did not answer looks the same).

It never pushes to fr34aky/fips-ui itself, nor to its Nostr remote, which
pushes to GitHub too: a branch there would run as a same-repository pull
request, with a write-scoped token and the repository's environments; from a
fork it gets a read-only token and neither. It opens no GitHub pull request
either. One you open yourself is not held for the approval outside
contributors need, so read what the branch does to `.github/` first (the
script says when it changes it), then:

```sh
gh pr create --repo fr34aky/fips-ui --head <fork owner>:<branch> \
  --title "<subject> (ngit <id>)" --body "Mirrored from ngit; review happens there."
```

Nothing flows back: CI results and GitHub comments are not posted to ngit.
The script's header has the rest.
