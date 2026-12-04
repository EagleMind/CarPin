# Builds a local OSRM walking-route server for Parkhere.
#   .\osrm\setup.ps1                      # Tunisia (default)
#   .\osrm\setup.ps1 -Region europe/germany/berlin
# Re-run it to refresh the map data. Then: docker compose -f osrm/docker-compose.yml up -d
param(
  [string]$Region = 'africa/tunisia',
  [string]$Image = 'ghcr.io/project-osrm/osrm-backend:v6.0.0'
)
$ErrorActionPreference = 'Stop'

$data = Join-Path $PSScriptRoot 'data'
New-Item -ItemType Directory -Force $data | Out-Null
$pbf = Join-Path $data 'region.osm.pbf'

Write-Host "Downloading $Region from Geofabrik..."
Invoke-WebRequest "https://download.geofabrik.de/$Region-latest.osm.pbf" -OutFile $pbf

# Remove graph files from a previous build so stale data never mixes in.
Get-ChildItem $data -Filter 'region.osrm*' | Remove-Item -Force

$mount = "${data}:/data"
Write-Host 'Extracting with the foot profile...'
docker run --rm -t -v $mount $Image osrm-extract -p /opt/foot.lua /data/region.osm.pbf
if ($LASTEXITCODE) { throw 'osrm-extract failed' }
Write-Host 'Partitioning...'
docker run --rm -t -v $mount $Image osrm-partition /data/region.osrm
if ($LASTEXITCODE) { throw 'osrm-partition failed' }
Write-Host 'Customizing...'
docker run --rm -t -v $mount $Image osrm-customize /data/region.osrm
if ($LASTEXITCODE) { throw 'osrm-customize failed' }

Write-Host "Done. Start the server with: docker compose -f osrm/docker-compose.yml up -d"
