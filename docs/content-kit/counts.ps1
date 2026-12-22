<#
  counts.ps1 (content kit): the numbers for a job's report and for docs/PLAN.md section 6. Reads only.

    powershell -NoProfile -ExecutionPolicy Bypass -File counts.ps1 -Exam network-plus
    ... -Since <commit>                    also "N more, so M" against the packs at that commit
    ... -Disp "<folder>\u0*\disp-*.tsv"    also the writers' disposition tallies, per unit folder and in all
    ... -Presort "<folder>\presort-*"      also what presort.ps1 cleared and folded

  1. Per unit: questions and flashcards in data\<exam> (or at -Ref), the question id range, and with -Since the
     questions added since that commit.
  2. Checks the unit counts docs/PLAN.md section 6 gives for the exam ("so 185", or "N questions" when no "so"
     follows) against the packs, and prints MISMATCH for each that differs.
  3. With -Disp: each disp-*.tsv (columns row, item, disposition, ...) tallied by its first word, per folder (one
     folder per unit) and in all, with shares of the rows.
  4. With -Presort: rows, folded, cleared (by tier), and sent to writers, from each presort folder's tsv files.
#>
param(
  [ValidateSet('a-plus-core-1', 'a-plus-core-2', 'network-plus', 'security-plus')][string]$Exam,
  [string]$Ref = "",
  [string]$Since = "",
  [string]$Disp = "",
  [string]$Presort = "",
  [string]$Repo = "C:\CompTIA Website"
)
$ErrorActionPreference = "Stop"
if (-not $Exam) { throw "-Exam is required: a-plus-core-1, a-plus-core-2, network-plus, or security-plus" }
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Read-At([string]$at, [string]$rel) {
  if ($at) { $t = (& git.exe -C $Repo show "${at}:$rel" 2>$null) -join "`n"; if ($LASTEXITCODE) { return $null }; return $t }
  $p = Join-Path $Repo $rel; if (-not (Test-Path $p)) { return $null }; return [IO.File]::ReadAllText($p, $utf8)
}
function Get-Packs([string]$at, [string]$kind) {
  $h = @{}; $m = Read-At $at "data/$Exam/$kind/manifest.json"; if (-not $m) { return $h }
  foreach ($p in ($m | ConvertFrom-Json).packs) { $t = Read-At $at "data/$Exam/$kind/$p"; if ($t) { $h[$p] = $t | ConvertFrom-Json } }
  return $h
}

# ---- 1. per-unit counts ----
$qp = Get-Packs $Ref "questions"; $fp = Get-Packs $Ref "flashcards"
$old = if ($Since) { Get-Packs $Since "questions" } else { @{} }
$counts = @{}
"Unit`tQuestions`tFlashcards`tIds$(if ($Since) { "`tAdded since $Since" })"
foreach ($p in (@($qp.Keys) + @($fp.Keys) | Sort-Object -Unique)) {
  $u = [int]($p -replace '^unit-(\d+)\.json$', '$1')
  $q = @(); if ($qp[$p]) { $q = @($qp[$p].questions) }
  $f = @(); if ($fp[$p]) { $f = @($fp[$p].flashcards) }
  $counts[$u] = $q.Count
  $ids = if ($q.Count) { "$($q[0].id) to $($q[$q.Count - 1].id)" } else { "-" }
  $add = ""; if ($Since) { $o = 0; if ($old[$p]) { $o = @($old[$p].questions).Count }; $add = "`t$($q.Count - $o) (from $o)" }
  "$u.0`t$($q.Count)`t$($f.Count)`t$ids$add"
}

# ---- 2. docs/PLAN.md section 6 ----
$plan = [IO.File]::ReadAllText("$Repo\docs\PLAN.md", $utf8)
$s6 = [regex]::Match($plan, '(?ms)^## 6\..*?(?=^## 7\.|\z)').Value
$name = @{ 'a-plus-core-1' = 'A\+ Core 1'; 'a-plus-core-2' = 'A\+ Core 2'; 'network-plus' = 'Network\+'; 'security-plus' = 'Security\+' }[$Exam]
$items = @([regex]::Matches($s6, "(?m)^\d+\. .*$") | ForEach-Object { $_.Value } | Where-Object { $_ -match "^\d+\. (Done: )?$name" })
$checked = 0; $mism = 0
$total = 0; foreach ($v in $counts.Values) { $total += $v }
foreach ($it in $items) {
  # An item that gives the exam's total ("so 679 in all") is checked on the total: its unit counts are history.
  $inAll = if ($it -match '\bin all\b') { [regex]::Matches($it, '\bso (\d+)\b') } else { @() }
  if ($inAll.Count) { $n = [int]$inAll[$inAll.Count - 1].Groups[1].Value; $checked++
    if ($n -ne $total) { $mism++; "MISMATCH docs/PLAN.md section 6: the exam total says $n questions, the packs have $total" }; continue }
  foreach ($m in [regex]::Matches($it, 'Unit (\d+)\.0 (done )?\(')) {
    $u = [int]$m.Groups[1].Value; $i = $m.Index + $m.Length; $depth = 1; $j = $i
    while ($j -lt $it.Length -and $depth -gt 0) { if ($it[$j] -eq '(') { $depth++ } elseif ($it[$j] -eq ')') { $depth-- }; $j++ }
    $seg = $it.Substring($i, $j - $i - 1)
    $so = [regex]::Matches($seg, '\bso (\d+)\b'); $n = $null
    if ($so.Count) { $n = [int]$so[$so.Count - 1].Groups[1].Value } elseif ($seg -match '^[^;]*?(\d+) questions') { $n = [int]$Matches[1] }
    if ($n -eq $null -or -not $counts.ContainsKey($u)) { continue }
    $checked++
    if ($n -ne $counts[$u]) { $mism++; "MISMATCH docs/PLAN.md section 6: Unit $u.0 says $n questions, the pack has $($counts[$u])" }
  }
}
"docs/PLAN.md section 6: $checked unit counts checked, $mism mismatched"

# ---- 3. disposition tallies ----
if ($Disp) {
  $order = "asked", "same-row", "new", "skip", "other-unit", "not-settled", "no-reading"
  $tot = @{}; $all = 0; $byDir = [ordered]@{}
  foreach ($f in (Get-ChildItem $Disp | Sort-Object FullName)) {
    $d = Split-Path (Split-Path $f.FullName -Parent) -Leaf
    if (-not $byDir.Contains($d)) { $byDir[$d] = @{} }
    foreach ($l in ([IO.File]::ReadAllLines($f.FullName, $utf8) | Select-Object -Skip 1)) {
      $c = $l -split "`t"; if ($c.Count -lt 3 -or -not $c[0].Trim()) { continue }
      $k = (($c[2].Trim()) -split ' ')[0]
      if ($k -eq 'skip' -and $l -match '(?i)not on (the )?objectives') { $k = 'skip (not on objectives)' }
      $byDir[$d][$k] = 1 + [int]$byDir[$d][$k]; $tot[$k] = 1 + [int]$tot[$k]; $all++
    }
  }
  function Fmt($h) { $n = 0; foreach ($v in $h.Values) { $n += $v }; $keys = @($order | ForEach-Object { $_; if ($_ -eq 'skip') { 'skip (not on objectives)' } }) + @($h.Keys | Where-Object { ($order -notcontains $_) -and $_ -ne 'skip (not on objectives)' } | Sort-Object)
    "$n rows: " + ((@($keys | Where-Object { $h[$_] }) | ForEach-Object { "$_ $($h[$_]) ($([Math]::Round(100 * $h[$_] / $n))%)" }) -join ", ") }
  foreach ($d in $byDir.Keys) { "dispositions $d`: " + (Fmt $byDir[$d]) }
  "dispositions, all: " + (Fmt $tot)
}

# ---- 4. pre-sort results ----
if ($Presort) {
  foreach ($d in (Get-ChildItem $Presort -Directory | Sort-Object Name)) {
    $s = "$($d.FullName)\summary.txt"; if (Test-Path $s) { "presort $($d.Name): " + ([IO.File]::ReadAllLines($s, $utf8)[0]) }
  }
}
