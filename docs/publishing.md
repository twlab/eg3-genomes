# Automatic publication to S3

The editable catalog lives in [source/](../source). GitHub Actions builds the JSON files EG3 reads from [the public catalog](https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/index.json). The destination is `s3://washu-track-host/public/eg3/genomes/` in `us-east-1`. Ordinary edits need only GitHub access. Never edit these public JSON files directly in S3. The next successful run can replace manual changes.

## Make and check an update

1. Follow [Change a genome on GitHub](../README.md#change-a-genome-on-github). In the pull request, open the **build** check and review the changed file list. The check validates definitions and tests the publisher offline. Check new sequence, track and search URLs separately.
2. After merging, open [Actions → Build GenomeHub catalog](https://github.com/twlab/eg3-genomes/actions/workflows/build.yml). Pick the **push** run on **main** for your merge commit. Wait for both **build** and **publish**.
3. Check **S3 publication** on the run summary. It reports the number of files checked, published and unchanged, plus the changed filenames. A green build alone does not confirm publication. For example, a documentation edit normally publishes zero files.
4. Open the public file, such as [hg38.json](https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/hg38.json), and check the assembly in a fresh tab of a [connected browser](../README.md#use-the-catalog-in-eg3). Existing tabs can keep loaded definitions in memory.

The **eg3-genomes** artifact is a complete ZIP of the validated build, retained for 30 days. It is available even if publication fails. The workflow updates only the catalog. EG3 application code, mirror configuration and the data files linked from the catalog have separate release processes.

## What the workflow does

| Event in this repository | Build and run offline tests | Publish |
| --- | --- | --- |
| Pull request into `main` | Yes | Never |
| Merge or direct push to `main` | Yes | After a successful build |
| **Run workflow** on `main` | Yes | Reconcile with the current public files |
| **Run workflow** on another branch | Yes | Never |

The [workflow](../.github/workflows/build.yml) runs one publisher at a time. It skips superseded builds before requesting AWS credentials. The publisher downloads the validated artifact from the same run and checks its digest. It checks the branch tip again after the comparison and before publishing a changed index.

1. [The publisher](../tools/publish.mjs) reads the public index and every assembly, every managed [public track hub](public-track-hubs.md) and the [ENCODE collections](encode.md) in the build, with up to eight concurrent reads. It compares bytes, checks public access and CORS for the WashU origin, and checks the JSON content type and cache policy. A missing published ID, incompatible chromosome list, or unexpected file blocks the update. Comparing the full catalog also picks up changes from a missed run.
2. New and changed hub and collection files are published and verified before the assemblies that list them. Only changed files are uploaded. Each update uses the ETag observed during comparison. A new ID uses a create-only request. If another writer changes the target in the meantime, the S3 condition prevents the overwrite. An unlisted file can be reused only if its bytes already match.
3. Each upload uses `Content-Type: application/json` and `Cache-Control: no-cache`. The ENCODE collections also use `Content-Encoding: gzip`. The publisher reads each file back through the public URL and checks its decoded bytes and headers. It uploads and verifies [index.json](https://washu-track-host.s3.amazonaws.com/public/eg3/genomes/index.json) last if changed.

Publication is atomic **per file**. During a multi-file update, readers can see some updated assemblies before others. A failed run can leave verified files in place. The publisher never deletes objects. Normal S3 request, storage and transfer charges apply.

### Preview without credentials

Use Node.js 22 from the repository root. The last command contacts the public catalog and makes no writes.

```sh
node tools/build.mjs
node --test tools/publish.test.mjs
node tools/publish.mjs genomes
```

## Retry, pause or undo a change

- **Retry the latest build.** In [Actions](https://github.com/twlab/eg3-genomes/actions/workflows/build.yml), choose **Run workflow**, select **main**, then **Run workflow**. A fresh run checks every file and skips anything already in sync. Re-running an older commit cannot be used to roll back.
- **Pause publication.** Under **Settings → Secrets and variables → Actions → Variables**, set the repository variable `EG3_GENOMES_PUBLISH_PAUSED` to `true`. Builds continue. This skips future publish jobs. Check for an already running job separately. Remove the variable and run the workflow on **main** to resume. The AWS role remains available during a pause.
- **Undo an edit.** Revert the merged PR on GitHub or copy the affected source definitions from a known good commit into a new PR. Keep published IDs and their coordinates intact. For a newly added assembly, fix its definition in place. Give different coordinates a new ID. Merge and verify **S3 publication**. The [initial catalog tag](https://github.com/twlab/eg3-genomes/tree/published-2026-12-18) is a baseline. Subsequent releases are identified by successful publish runs and commit SHAs. The bucket had versioning disabled at setup.

| Symptom | What to check |
| --- | --- |
| **publish** skipped | Check the event, branch, pause variable and whether a newer commit has already reached `main`. |
| AWS sign-in fails | Check the role variable and exact trust policy below. Keep the branch restriction in place. |
| HTTP failure, CORS or metadata error | Check the failing public URL and its response headers. Correct access or metadata with the bucket administrator before retrying. A missing live index or listed assembly requires administrator recovery from a known good build. |
| Conditional write fails | Compare the live file with the intended source. Reconcile any outside edit in a PR, then run the latest workflow. |
| Unlisted file after an interrupted addition | Restore the exact definition that produced the uploaded file, let it finish publishing the index, then make the follow-up edit. Investigate an unfamiliar object before proceeding. |

## AWS and GitHub settings for administrators

The AWS account has a GitHub [OpenID Connect provider](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) for `https://token.actions.githubusercontent.com` with audience `sts.amazonaws.com`. GitHub stores the ARN of the **EG3GenomeHubPublisher** role in the repository Actions variable `EG3_GENOMES_ROLE_ARN`. No long-lived AWS access keys are stored in GitHub.

- [Role trust template](aws/role-trust.json) — replace `ACCOUNT_ID` with the bucket owner's AWS account ID when comparing or restoring. The exact [OIDC subject](https://docs.github.com/en/actions/reference/security/oidc) includes both numeric IDs and `refs/heads/main`. Renaming the repository or adding a GitHub environment to the job can change that subject.
- [EG3GenomeHubObjects inline policy](aws/catalog-access.json) — permits `s3:GetObject` and [conditional](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes-enforce.html) `s3:PutObject` for `public/eg3/genomes/*.json` in this bucket. It grants no list, delete, ACL or bucket administration permissions.
- Only the publish job requests `id-token: write`. It requests a 15-minute AWS session. Both jobs have read-only repository contents access. The repository Actions allowlist pins checkout, setup-node, upload-artifact, download-artifact and configure-aws-credentials to the exact commits in the workflow. Update the allowlist and workflow together when upgrading actions.

**Treat write access to main as publishing access.** The role trusts the repository and branch. Anyone able to change a workflow on that branch could request the role. Restrict direct pushes, review workflow and tool changes carefully, and consider a branch rule requiring reviewed PRs. For emergency revocation, an AWS administrator can remove the role's S3 permissions and revoke active sessions. Leave the account-wide identity provider in place for other roles.
