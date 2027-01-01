# Kills the SeatRush worker process mid-flight and verifies no double-booking occurs.
param([string]$ProcessName = "worker")
Write-Host "[chaos] Stopping $ProcessName processes..." -ForegroundColor Yellow
Get-Process -Name $ProcessName -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
Write-Host "[chaos] Running oversell invariant audit..." -ForegroundColor Cyan
Get-Content tests/chaos/audit-oversell.sql -Raw | docker exec -i seatrush-postgres psql -U seatrush -d seatrush
Write-Host "[chaos] Restart 'go run ./cmd/worker' to verify expired holds & dropped callbacks recover." -ForegroundColor Green
