<#
  ledger.ps1 (content kit): the disposition ledger. Every keyed row a writer has decided, keyed by the row's
  question text (stem, choices in any order, key; presort-core.cs Sig), not its row number, so a later top-off
  or a new save of his workbook sends writers only the rows nobody has decided yet (presort.ps1 -Ledger).

    powershell -NoProfile -ExecutionPolicy Bypass -File ledger.ps1 -Exam network-plus -Unit 6.0 -Rows <rows.tsv> -Disp "<job>\u06\disp-*.tsv" -Job "Network+ Top off" -Ledger <ledger.tsv>

  Adds one line per row of the disp files (columns row, item, disposition, ref, ...): sig, unit, disposition
  (its first word), ref, refHash (for asked: the deciding question's stem and key as they are now, so a later
  change to that question reopens the row), row, item, job, date, note. A row already in the ledger for the unit
  is replaced (the newer decision wins). The rows file is the one the writers' row numbers come from.
  -Ref <commit> reads the published packs at that commit for refHash (default data\<exam>).
#>
param(
  [ValidateSet('a-plus-core-1', 'a-plus-core-2', 'network-plus', 'security-plus')][string]$Exam,
  [Parameter(Mandatory)][string]$Unit,
  [Parameter(Mandatory)][string]$Rows,
  [Parameter(Mandatory)][string]$Disp,
  [Parameter(Mandatory)][string]$Job,
  [Parameter(Mandatory)][string]$Ledger,
  [string]$Ref = "",
  [string]$Date = "",
  [string]$Repo = "C:\CompTIA Website"
)
$ErrorActionPreference = "Stop"
if (-not $Exam) { throw "-Exam is required" }
if (-not $Date) { $Date = (Get-Date).ToString("yyyy-MM-dd") }
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -Path (Join-Path $PSScriptRoot "presort-core.cs")
function Read-RepoFile([string]$rel) {
  if ($Ref) { $t = (& git.exe -C $Repo show "${Ref}:$rel") -join "`n"; if ($LASTEXITCODE) { throw "git show failed: $rel" }; return $t }
  return [IO.File]::ReadAllText((Join-Path $Repo $rel), $utf8)
}
# The published questions, for refHash.
$qhash = @{}
$man = (Read-RepoFile "data/$Exam/questions/manifest.json") | ConvertFrom-Json
foreach ($p in $man.packs) { foreach ($q in ((Read-RepoFile "data/$Exam/questions/$p") | ConvertFrom-Json).questions) {
  $keys = @(@($q.answer) | ForEach-Object { $a = $_; ($q.choices | Where-Object { $_.id -eq $a }).text }) | ForEach-Object { [PsCore]::Norm($_) } | Sort-Object
  $qhash[$q.id] = [PsCore]::Hash([PsCore]::Norm($q.stem) + "#" + ($keys -join "|")) } }
# The rows.
$lines = [IO.File]::ReadAllLines($Rows, $utf8); $hdr = $lines[0] -split "`t"
function Col([string]$pat) { for ($i = 0; $i -lt $hdr.Count; $i++) { if ($hdr[$i] -match $pat) { return $i } }; return -1 }
$cQ = Col '^Question$'; $cKey = Col '^Correct$'; $cCh = @(); foreach ($L in "ABCDEFGHI".ToCharArray()) { $cCh += (Col "^Choice $L$") }
$byRow = @{}; foreach ($ln in ($lines | Select-Object -Skip 1)) { $c = $ln -split "`t"; $byRow[$c[0]] = $c }
function Get-Sig([string]$r) {
  $c = $byRow[$r]; if (-not $c) { return $null }
  $ch = @(); $letters = @(); for ($i = 0; $i -lt 9; $i++) { $ci = $cCh[$i]; if ($ci -ge 0 -and $ci -lt $c.Count -and $c[$ci]) { $ch += $c[$ci]; $letters += "ABCDEFGHI"[$i] } }
  $keys = @(); foreach ($k in ($c[$cKey] -replace "[^A-I]", "").ToCharArray()) { $ix = [array]::IndexOf($letters, $k); if ($ix -ge 0) { $keys += $ch[$ix] } }
  $it = New-Object PsItem; $it.Stem = $c[$cQ]; $it.Choices = [string[]]$ch; $it.Keys = [string[]]$keys; [PsCore]::Prepare($it)
  return [PsCore]::Sig($it)
}
# The ledger.
$head = "sig`tunit`tdisposition`tref`trefHash`trow`titem`tjob`tdate`tnote"
$led = [ordered]@{}
if (Test-Path $Ledger) { foreach ($l in ([IO.File]::ReadAllLines($Ledger, $utf8) | Select-Object -Skip 1)) { $c = $l -split "`t"; $led["$($c[0])`t$($c[1])"] = $l } }
$added = 0; $replaced = 0; $missing = 0; $tally = @{}
foreach ($f in (Get-ChildItem $Disp | Sort-Object Name)) {
  foreach ($l in ([IO.File]::ReadAllLines($f.FullName, $utf8) | Select-Object -Skip 1)) {
    $c = $l -split "`t"; if ($c.Count -lt 3 -or -not $c[0].Trim()) { continue }
    $r = $c[0].Trim(); $sig = Get-Sig $r
    if (-not $sig) { $missing++; continue }
    $d = (($c[2].Trim()) -split ' ')[0]
    $ref = if ($c.Count -gt 3 -and $c[3].Trim()) { $c[3].Trim() } else { (($c[2].Trim()) -split ' ', 2)[1] }
    $rid = (("$ref") -split '[ ,;]')[0]
    $rh = if ($d -eq 'asked' -and $qhash.ContainsKey($rid)) { $qhash[$rid] } else { "" }
    $note = if ($c.Count -gt 7) { ($c[7] -replace "[`t`r`n]", " ") } else { "" }
    $key = "$sig`t$Unit"
    if ($led.Contains($key)) { $replaced++ } else { $added++ }
    $led[$key] = "$sig`t$Unit`t$d`t$ref`t$rh`t$r`t$($c[1])`t$Job`t$Date`t$note"
    $tally[$d] = 1 + [int]$tally[$d]
  }
}
if ($missing) { throw "$missing disp rows are not in ${Rows}: give the rows file the writers' row numbers came from" }
[IO.File]::WriteAllLines($Ledger, [string[]](@($head) + @($led.Values)), $utf8)
"ledger ${Ledger}: $added added, $replaced replaced, $($led.Count) in all; this unit: " + (($tally.Keys | Sort-Object | ForEach-Object { "$_ $($tally[$_])" }) -join ", ")
