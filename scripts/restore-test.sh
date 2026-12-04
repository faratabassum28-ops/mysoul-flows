#!/bin/sh
# Proves the newest backup really restores: loads it into a scratch database and compares counts with the live one.
set -e
f=$(ls -t backups/fms-*.gz 2>/dev/null | head -1); [ -n "$f" ] || { echo "No backup found in ./backups yet"; exit 1; }
echo "Restoring $f into a scratch database..."
docker compose exec -T mongo mongorestore --archive --gzip --nsFrom='mysoul_fms.*' --nsTo='fms_restore_test.*' --drop < "$f"
COUNT='printjson({companies:db.orgs.countDocuments(),people:db.members.countDocuments(),flows:db.flows.countDocuments(),items:db.items.countDocuments(),tasks:db.tasks.countDocuments()})'
echo "Live:";     docker compose exec -T mongo mongosh --quiet mysoul_fms --eval "$COUNT"
echo "Restored:"; docker compose exec -T mongo mongosh --quiet fms_restore_test --eval "$COUNT"
docker compose exec -T mongo mongosh --quiet fms_restore_test --eval 'db.dropDatabase()' >/dev/null
echo "Restored counts should match the live ones, or be slightly lower if work happened since the backup."
