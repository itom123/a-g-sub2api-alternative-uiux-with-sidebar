# Importing Glaud memberships

The `glaud-import` command maps a reviewed legacy inventory to AG accounts. It works while `GLAUD_ENABLED` is off. Build it from the same commit as the AG server, in the `backend` directory.

```sh
go build -o /path/to/private/bin/glaud-import ./cmd/glaud-import
```

## Prepare the inventory

Use the source service's current effective capacity and all three historical membership records. Assign each source record a stable slot from 1 through 3 and keep that assignment on every run. Record its original lowercase 16-character opaque UID and its effective active flag. The database migration initially reserves three seats. Import adjusts that reservation to match the source inventory.

For each verified account, record its AG numeric user ID and set `owner_verified` to true only after the owner has reviewed proof of account control. Leave both fields out for an unresolved identity. An active unresolved record continues to reserve one seat. An inactive source identity confers no AG recording access. The importer preserves existing AG roles.

The following example uses fictional IDs. Supply the private manifest through an owner-readable local file on the trusted host. Keep the inventory and source preferences available until unresolved identities have been reconciled.

```json
{
  "capacity": 3,
  "members": [
    {
      "slot": 1,
      "legacy_uid": "1111111111111111",
      "active": true,
      "ag_user_id": 101,
      "owner_verified": true,
      "preferences": {
        "language": "en",
        "export_format": "md",
        "speaker_names": ["Example speaker"]
      }
    },
    {"slot": 2, "legacy_uid": "2222222222222222", "active": true},
    {"slot": 3, "legacy_uid": "3333333333333333", "active": false}
  ]
}
```

Supply the saved preferences when first linking a verified account. An empty language selects the worker default. Supported explicit languages are `zh`, `en`, `ja`, `ko`, `fr`, `es` and `de`. The supported export formats are `txt`, `md` and `docx`. Check the source inventory for pending access requests, recordings and uploads before cutover. Those require their own reconciliation and original expiry timestamps.

## Rehearse and apply

Rehearse the exact packaged migrations `901_fork_glaud_access.sql` and `902_fork_glaud_media.sql` against an isolated, same-host restored copy of the AG database. Verify previous AG account, API key and Career Concierge counts, exercise a synthetic Glaud workspace and account deletion, then confirm the old AG queries continue to work. The production deployment controller requires separate migration review.

Set `GLAUD_MIGRATION_DSN` through the trusted host's private environment. Check the database destination before each command. Run the dry run, then test the committed import twice on the restored copy.

```sh
glaud-import --manifest /private/path/members.json
glaud-import --manifest /private/path/members.json --apply
glaud-import --manifest /private/path/members.json --apply
```

Dry run executes the same checks and database operations inside a transaction and rolls it back. The JSON receipt reports the number of source members, mappings and unresolved active memberships. Inspect the private import receipt for historical source capacity and reservations; those fields no longer constrain membership or appear in the admin interface. The admin view shows current members and pending applications only. Repeated imports preserve later AG preference changes and revocations. A conflicting workspace, changed original source state, missing linked identity or deleted AG mapping stops the transaction. Resolve the conflict privately before continuing.

Apply to the production destination only during the reviewed rollout after the final legacy snapshot and ownership reconciliation. Membership import sends no email. Use a separate pilot workspace to verify the private worker connection and real session, approval and delivery flows before switching legacy entry points.
