
# Docker cleanup - Windows
# Retains 14 days of build cache.
# Removes dangling images only.
# Never prunes volumes or containers.

$ErrorActionPreference = "Stop"

$LogDirectory = "C:\Projects\ShatteredArchive\deploy\scripts\DockerCleanup.ps1"
$LogFile = Join-Path $LogDirectory "docker-cleanup.log"

New-Item -ItemType Directory -Force -Path $LogDirectory | Out-Null

Start-Transcript -Path $LogFile -Append

try {
    Write-Output "=== Docker cleanup started: $(Get-Date) ==="

    # Confirm Docker is available before attempting cleanup.
    docker info | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw "Docker is unavailable. Is Docker Desktop running?"
    }

    # Remove build cache older than 14 days.
    Write-Output "`nCleaning old build cache..."
    docker builder prune -af --filter "until=336h"

    if ($LASTEXITCODE -ne 0) {
        throw "Build cache cleanup failed."
    }

    # Remove dangling, untagged images only.
    Write-Output "`nCleaning dangling images..."
    docker image prune -f

    if ($LASTEXITCODE -ne 0) {
        throw "Image cleanup failed."
    }

    Write-Output "`nCurrent Docker disk usage:"
    docker system df

    Write-Output "`n=== Docker cleanup completed ==="
}
catch {
    Write-Output "ERROR: $_"
}
finally {
    Stop-Transcript
}
