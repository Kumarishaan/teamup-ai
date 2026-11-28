# Uploads secrets from the root .env to Google Secret Manager (values are never printed).
# Usage (from the repo root):  powershell -ExecutionPolicy Bypass -File tools\gcp-secrets.ps1
# Re-running adds a new version to secrets that already exist.

$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '..\.env'
if (-not (Test-Path $envFile)) { throw ".env not found at $envFile" }

# .env key -> Secret Manager secret name
$map = [ordered]@{
  'MONGODB_URI'          = 'mongodb-uri'
  'JWT_SECRET'           = 'jwt-secret'
  'GEMINI_API_KEY'       = 'gemini-key'
  'GITHUB_CLIENT_SECRET' = 'gh-secret'
}

$values = @{}
foreach ($line in Get-Content $envFile) {
  if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') { $values[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
}

$project = (gcloud config get-value project 2>$null)
if (-not $project) { throw 'No gcloud project set. Run: gcloud config set project <PROJECT_ID>' }
Write-Host "Project: $project"

foreach ($key in $map.Keys) {
  $name = $map[$key]
  $value = $values[$key]
  if (-not $value) { Write-Host "SKIP  $key is empty in .env"; continue }
  if ($key -eq 'MONGODB_URI' -and $value -notmatch '^mongodb(\+srv)?://') { Write-Host "SKIP  MONGODB_URI is not a mongodb URI"; continue }
  if ($key -eq 'MONGODB_URI' -and $value -match '127\.0\.0\.1|localhost') { Write-Host "SKIP  MONGODB_URI points to localhost - set your Atlas URI first"; continue }

  # Write without a trailing newline so the secret is byte-exact, then delete the temp file.
  $tmp = [System.IO.Path]::GetTempFileName()
  try {
    [System.IO.File]::WriteAllText($tmp, $value)
    gcloud secrets describe $name --project $project *> $null
    if ($LASTEXITCODE -eq 0) {
      gcloud secrets versions add $name --data-file=$tmp --project $project | Out-Null
      Write-Host "OK    $name (new version)"
    } else {
      gcloud secrets create $name --data-file=$tmp --replication-policy=automatic --project $project | Out-Null
      Write-Host "OK    $name (created)"
    }
  } finally {
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  }
}

# Let Cloud Run's default service account read the secrets.
$num = gcloud projects describe $project --format='value(projectNumber)'
gcloud projects add-iam-policy-binding $project `
  --member="serviceAccount:$num-compute@developer.gserviceaccount.com" `
  --role='roles/secretmanager.secretAccessor' --condition=None | Out-Null
Write-Host "OK    Cloud Run can read the secrets"
