# Restarts Redis during active traffic to prove PostgreSQL preserves inventory correctness.
Write-Host "[chaos] Restarting seatrush-redis..." -ForegroundColor Yellow
docker restart seatrush-redis
Start-Sleep -Seconds 3
Write-Host "[chaos] Running oversell invariant audit..." -ForegroundColor Cyan
Get-Content tests/chaos/audit-oversell.sql -Raw | docker exec -i seatrush-postgres psql -U seatrush -d seatrush
Write-Host "[chaos] Done. Expect 0 rows above." -ForegroundColor Green
